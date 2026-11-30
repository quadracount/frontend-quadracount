import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { outage, received } from "./fakeBff";
import { renderApp } from "./renderApp";

const openGroup = () => renderApp("/grupos/g-depto", { as: "u-martin" });

describe("Detalle del grupo", () => {
  it("muestra el saldo, los gastos, los balances y el plan para saldar", async () => {
    openGroup();
    expect(await screen.findByRole("heading", { name: "Depto Los Carrera 1450" })).toBeTruthy();
    expect(await screen.findByText("Te deben 2 personas")).toBeTruthy();
    expect(screen.getByText("Gas")).toBeTruthy();
    expect(screen.getByText(/Interpretado por el asistente/)).toBeTruthy();
    expect(screen.getByText("Diego → tú")).toBeTruthy();
    expect(screen.getByText("Sofía → Camila")).toBeTruthy();
  });

  it("filtra los gastos que pagué yo", async () => {
    const { user } = openGroup();
    await screen.findByText("Gas");
    await user.click(screen.getByRole("tab", { name: "Pagados por mí" }));
    expect(screen.queryByText("Gas")).toBeNull();
    expect(screen.getByText("Mercadería y útiles de aseo")).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Todos" }));
    expect(screen.getByText("Gas")).toBeTruthy();
  });

  it("registra un pago y actualiza el plan", async () => {
    const { user } = openGroup();
    const row = (await screen.findByText("Diego → tú")).closest("li")!;
    await user.click(within(row).getByRole("button", { name: "Registrar pago" }));

    expect(received.some((r) => r.operationName === "RegisterPayment")).toBe(true);
    await screen.findByText("Sofía → tú");
    expect(screen.queryByText("Diego → tú")).toBeNull();

    // Un pago en el que no participo no se puede registrar desde aquí
    const other = screen.getByText("Sofía → Camila").closest("li")!;
    expect((within(other).getByRole("button", { name: "Registrar pago" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("muestra el error si el pago no se puede registrar", async () => {
    const { user } = openGroup();
    const row = (await screen.findByText("Diego → tú")).closest("li")!;
    outage.balances = true;
    await user.click(within(row).getByRole("button", { name: "Registrar pago" }));
    expect(await screen.findByText("balances-service no está disponible")).toBeTruthy();
  });

  it("si balances-service está caído, avisa en el panel de saldos", async () => {
    outage.balances = true;
    openGroup();
    expect((await screen.findAllByText("Saldos no disponibles por ahora.")).length).toBeGreaterThan(0);
    expect(screen.getByText("Gas")).toBeTruthy();
  });

  it("un grupo ajeno o que no existe muestra Grupo no encontrado", async () => {
    renderApp("/grupos/g-depto", { as: "u-ana" });
    expect(await screen.findByRole("heading", { name: "Grupo no encontrado" })).toBeTruthy();
  });

  it("si groups-service falla, lo dice", async () => {
    outage.groups = true;
    openGroup();
    expect(await screen.findByRole("heading", { name: "No se pudo cargar el grupo" })).toBeTruthy();
  });

  it("la tecla N abre Nuevo gasto", async () => {
    const { user } = openGroup();
    await screen.findByText("Gas");
    await user.keyboard("n");
    expect(await screen.findByRole("heading", { name: "Nuevo gasto" })).toBeTruthy();
  });

  describe("miembros", () => {
    async function openMembers() {
      const view = openGroup();
      await screen.findByText("Diego → tú");
      await view.user.click(screen.getByRole("button", { name: "Miembros" }));
      return { ...view, dialog: await screen.findByRole("dialog", { name: "Miembros" }) };
    }

    it("no deja quitar a alguien con deuda y muestra el aviso", async () => {
      const { user, dialog } = await openMembers();
      const diego = within(dialog).getByText("Diego").closest("li")!;
      await user.click(within(diego).getByRole("button", { name: "Quitar" }));

      const blocked = await screen.findByRole("dialog", { name: "No puedes quitar a Diego todavía" });
      expect(within(blocked).getByText("−$8.000")).toBeTruthy();
      await user.click(within(blocked).getByRole("button", { name: "Entendido" }));

      // Vuelve a la lista de miembros; "Ver balances" cierra todo
      const again = await screen.findByRole("dialog", { name: "Miembros" });
      await user.click(within(within(again).getByText("Diego").closest("li")!).getByRole("button", { name: "Quitar" }));
      await user.click(await screen.findByRole("button", { name: "Ver balances" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("agrega por correo y quita a quien no tiene saldo", async () => {
      const { user, dialog } = await openMembers();
      const email = within(dialog).getByLabelText(/Agregar por correo/);

      await user.type(email, "nadie@correo.cl");
      await user.click(within(dialog).getByRole("button", { name: "Agregar" }));
      expect(await within(dialog).findByText("No hay ninguna cuenta registrada con ese correo")).toBeTruthy();

      await user.clear(email);
      await user.type(email, "ana@quadracount.dev");
      await user.click(within(dialog).getByRole("button", { name: "Agregar" }));
      const ana = (await within(dialog).findByText("Ana")).closest("li")!;

      await user.click(within(ana).getByRole("button", { name: "Quitar" }));
      await within(dialog).findByText("Camila");
      expect(within(dialog).queryByText("Ana")).toBeNull();

      await user.click(within(dialog).getByRole("button", { name: "Listo" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
