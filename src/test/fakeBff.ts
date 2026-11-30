/**
 * BFF falso para los tests: ejecuta cada consulta con el schema GraphQL real del
 * BFF (copia en schema.graphql) contra datos en memoria. Si el frontend pide un
 * campo que el BFF no tiene, la consulta falla igual que en producción.
 */
import { buildSchema, graphql, GraphQLError } from "graphql";
import sdl from "./schema.graphql?raw";

const schema = buildSchema(sdl);

interface UserRow {
  id: string;
  name: string;
  email: string;
}
interface ShareRow {
  userId: string;
  amount: number;
}
interface ExpenseRow {
  id: string;
  groupId: string;
  description: string;
  amount: number;
  paidBy: string;
  shares: ShareRow[];
  source: "MANUAL" | "ASSISTANT";
  createdAt: string;
}
interface ActivityRow {
  id: string;
  groupId: string;
  text: string;
  actorName: string;
  createdAt: string;
}
interface GroupRow {
  id: string;
  name: string;
  members: string[];
}

/** Interruptores para simular fallas. */
export const outage = { balances: false, network: false, groups: false };

/** Operaciones que llegaron al BFF, para revisar qué pidió el frontend. */
export const received: { operationName: string; variables: Record<string, unknown> }[] = [];

let users: UserRow[];
let groups: GroupRow[];
let expenses: ExpenseRow[];
let activity: ActivityRow[];
let nets: Map<string, number>; // "grupo:usuario" -> saldo

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

export function resetFakeBff() {
  outage.balances = false;
  outage.network = false;
  outage.groups = false;
  received.length = 0;
  users = [
    ["u-martin", "Martín"],
    ["u-camila", "Camila"],
    ["u-sofia", "Sofía"],
    ["u-diego", "Diego"],
    ["u-valentina", "Valentina"],
    ["u-ana", "Ana"],
  ].map(([id, name]) => ({ id, name, email: `${id.slice(2)}@quadracount.dev` }));
  groups = [
    { id: "g-depto", name: "Depto Los Carrera 1450", members: ["u-martin", "u-camila", "u-sofia", "u-diego"] },
    { id: "g-proyecto", name: "Proyecto Ingeniería de Software", members: ["u-martin", "u-valentina"] },
  ];
  expenses = [
    {
      id: "e-mercaderia",
      groupId: "g-depto",
      description: "Mercadería y útiles de aseo",
      amount: 45000,
      paidBy: "u-martin",
      shares: [
        { userId: "u-martin", amount: 12500 },
        { userId: "u-camila", amount: 12500 },
        { userId: "u-sofia", amount: 12500 },
        { userId: "u-diego", amount: 7500 },
      ],
      source: "ASSISTANT",
      createdAt: daysAgo(3),
    },
    {
      id: "e-gas",
      groupId: "g-depto",
      description: "Gas",
      amount: 18000,
      paidBy: "u-sofia",
      shares: ["u-martin", "u-camila", "u-sofia", "u-diego"].map((userId) => ({ userId, amount: 4500 })),
      source: "MANUAL",
      createdAt: daysAgo(1),
    },
  ];
  activity = [
    { id: "a-1", groupId: "g-depto", text: "Diego le pagó $10.000 a Martín", actorName: "Diego", createdAt: daysAgo(0) },
    { id: "a-2", groupId: "g-proyecto", text: "Valentina registró «Impresión»", actorName: "Valentina", createdAt: daysAgo(2) },
  ];
  nets = new Map([
    ["g-depto:u-martin", 12000],
    ["g-depto:u-camila", 1000],
    ["g-depto:u-sofia", -5000],
    ["g-depto:u-diego", -8000],
    ["g-proyecto:u-martin", -3500],
    ["g-proyecto:u-valentina", 3500],
  ]);
}
resetFakeBff();

function fail(code: string, message: string): never {
  throw new GraphQLError(message, { extensions: { code } });
}

const userById = (id: string) => users.find((u) => u.id === id)!;
const member = (id: string) => ({ userId: id, name: userById(id).name });
const netOf = (groupId: string, userId: string) => nets.get(`${groupId}:${userId}`) ?? 0;

function requireUser(ctx: Context): UserRow {
  const user = ctx.userId ? users.find((u) => u.id === ctx.userId) : undefined;
  if (!user) fail("UNAUTHENTICATED", "Tu sesión expiró o no es válida. Inicia sesión de nuevo.");
  return user;
}

function balancesUp() {
  if (outage.balances) fail("SERVICE_UNAVAILABLE", "balances-service no está disponible");
}

/** Plan para saldar: el que más debe le paga al que más le deben, hasta quedar en 0. */
function settlementPlan(group: GroupRow) {
  const debtors = group.members.map((id) => ({ id, amount: -netOf(group.id, id) })).filter((d) => d.amount > 0);
  const creditors = group.members.map((id) => ({ id, amount: netOf(group.id, id) })).filter((c) => c.amount > 0);
  const transfers = [];
  while (debtors.length && creditors.length) {
    debtors.sort((a, b) => b.amount - a.amount);
    creditors.sort((a, b) => b.amount - a.amount);
    const amount = Math.min(debtors[0].amount, creditors[0].amount);
    transfers.push({ from: member(debtors[0].id), to: member(creditors[0].id), amount });
    debtors[0].amount -= amount;
    creditors[0].amount -= amount;
    if (debtors[0].amount === 0) debtors.shift();
    if (creditors[0].amount === 0) creditors.shift();
  }
  return transfers;
}

function groupView(group: GroupRow, userId: string) {
  return {
    id: group.id,
    name: group.name,
    members: group.members.map(member),
    myBalance: () => (balancesUp(), netOf(group.id, userId)),
    balances: () => (balancesUp(), group.members.map((id) => ({ member: member(id), net: netOf(group.id, id) }))),
    settlementPlan: () => (balancesUp(), settlementPlan(group)),
    expenses: () =>
      expenses
        .filter((e) => e.groupId === group.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((e) => ({
          ...e,
          paidBy: member(e.paidBy),
          shares: e.shares.map((s) => ({ ...s, name: userById(s.userId).name })),
        })),
    activity: ({ limit }: { limit?: number }) =>
      activity
        .filter((a) => a.groupId === group.id)
        .slice(0, limit ?? 20)
        .map((a) => ({ ...a, groupName: group.name })),
  };
}

function groupFor(id: string, ctx: Context): GroupRow {
  const user = requireUser(ctx);
  if (outage.groups) fail("SERVICE_UNAVAILABLE", "groups-service no está disponible");
  const group = groups.find((g) => g.id === id);
  if (!group) fail("NOT_FOUND", "Grupo no encontrado");
  if (!group.members.includes(user.id)) fail("FORBIDDEN", "No eres miembro de este grupo");
  return group;
}

interface Context {
  userId?: string;
}

const root = {
  login: ({ email, password }: { email: string; password: string }) => {
    const user = users.find((u) => u.email === email);
    if (!user || password !== "quadra123") fail("UNAUTHENTICATED", "Correo o contraseña incorrectos");
    return { token: `token-${user.id}`, user };
  },
  register: ({ name, email }: { name: string; email: string }) => {
    if (users.some((u) => u.email === email)) fail("CONFLICT", "Ese correo ya está registrado");
    const user = { id: `u-${users.length}`, name, email };
    users.push(user);
    return { token: `token-${user.id}`, user };
  },
  me: (_: unknown, ctx: Context) => requireUser(ctx),
  myGroups: (_: unknown, ctx: Context) => {
    const user = requireUser(ctx);
    if (outage.groups) fail("SERVICE_UNAVAILABLE", "groups-service no está disponible");
    return groups.filter((g) => g.members.includes(user.id)).map((g) => groupView(g, user.id));
  },
  group: ({ id }: { id: string }, ctx: Context) => groupView(groupFor(id, ctx), ctx.userId!),
  myActivity: ({ limit }: { limit?: number }, ctx: Context) => {
    const user = requireUser(ctx);
    const mine = groups.filter((g) => g.members.includes(user.id));
    return activity
      .filter((a) => mine.some((g) => g.id === a.groupId))
      .slice(0, limit ?? 20)
      .map((a) => ({ ...a, groupName: mine.find((g) => g.id === a.groupId)!.name }));
  },
  createGroup: ({ name }: { name: string }, ctx: Context) => {
    const user = requireUser(ctx);
    if (!name.trim()) fail("BAD_USER_INPUT", "El nombre no puede estar vacío");
    const group = { id: `g-${groups.length}`, name: name.trim(), members: [user.id] };
    groups.push(group);
    return groupView(group, user.id);
  },
  addMember: ({ groupId, email }: { groupId: string; email: string }, ctx: Context) => {
    const group = groupFor(groupId, ctx);
    const user = users.find((u) => u.email === email);
    if (!user) fail("NOT_FOUND", "No hay ninguna cuenta registrada con ese correo");
    group.members.push(user.id);
    return groupView(group, ctx.userId!);
  },
  removeMember: ({ groupId, userId }: { groupId: string; userId: string }, ctx: Context) => {
    const group = groupFor(groupId, ctx);
    const net = netOf(groupId, userId);
    if (net !== 0) fail("CONFLICT", `No se puede quitar a ${userById(userId).name}: tiene saldo pendiente`);
    group.members = group.members.filter((id) => id !== userId);
    return groupView(group, ctx.userId!);
  },
  createExpense: ({ input }: { input: Omit<ExpenseRow, "id" | "createdAt"> & { groupId: string } }, ctx: Context) => {
    groupFor(input.groupId, ctx);
    const sum = input.shares.reduce((total, s) => total + s.amount, 0);
    if (sum !== input.amount) fail("BAD_USER_INPUT", "La suma de las partes no es igual al total");
    const expense = { ...input, id: `e-${expenses.length}`, createdAt: new Date().toISOString() };
    expenses.push(expense);
    return { ...expense, paidBy: member(expense.paidBy), shares: [] };
  },
  registerPayment: (
    args: { groupId: string; fromUserId: string; toUserId: string; amount: number },
    ctx: Context,
  ) => {
    groupFor(args.groupId, ctx);
    balancesUp();
    if (![args.fromUserId, args.toUserId].includes(ctx.userId!)) {
      fail("FORBIDDEN", "Solo puedes registrar pagos en los que participas");
    }
    nets.set(`${args.groupId}:${args.fromUserId}`, netOf(args.groupId, args.fromUserId) + args.amount);
    nets.set(`${args.groupId}:${args.toUserId}`, netOf(args.groupId, args.toUserId) - args.amount);
    return { from: member(args.fromUserId), to: member(args.toUserId), amount: args.amount };
  },
  parseExpenseText: (
    { groupId, text, paidBy }: { groupId: string; text: string; paidBy: string },
    ctx: Context,
  ) => {
    const group = groupFor(groupId, ctx);
    if (!text.includes("lucas")) fail("BAD_USER_INPUT", "No encontré el monto total");
    const shares = group.members.map((id) => ({ ...member(id), amount: id === "u-diego" ? 7500 : 12500 }));
    return {
      description: "Mercadería y útiles de aseo",
      amount: 45000,
      paidBy: member(paidBy),
      shares,
      interpretations: [
        { phrase: "45 lucas", meaning: "Monto total: $45.000" },
        { phrase: "Diego pone 5 lucas menos", meaning: "Diego paga $5.000 menos que el resto" },
        { phrase: "el resto en partes iguales", meaning: "($45.000 + $5.000) ÷ 4 = $12.500 por persona" },
      ],
      sumMatches: true,
    };
  },
};

/** Reemplaza a fetch: responde como el BFF en /graphql. */
export async function fakeFetch(_url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (outage.network) throw new TypeError("Failed to fetch");
  const { query, variables, operationName } = JSON.parse(String(init?.body)) as {
    query: string;
    variables?: Record<string, unknown>;
    operationName: string;
  };
  received.push({ operationName, variables: variables ?? {} });
  const auth = new Headers(init?.headers).get("authorization") ?? "";
  const userId = auth.startsWith("Bearer token-") ? auth.slice("Bearer token-".length) : undefined;

  const result = await graphql({
    schema,
    source: query,
    rootValue: root,
    contextValue: { userId } satisfies Context,
    variableValues: variables,
    operationName,
  });
  return new Response(JSON.stringify(result), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}
