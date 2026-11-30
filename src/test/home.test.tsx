import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { outage } from "./fakeBff";
import { renderApp } from "./renderApp";

describe("Inicio", () => {
  it("muestra los saldos sumados, los grupos y la actividad", async () => {
    renderApp("/", { as: "u-martin" });
    expect(await screen.findByText("+$8.500")).toBeTruthy();
    expect(screen.getByText("Sumando tus 2 grupos")).toBeTruthy();
    expect(screen.getByText("$12.000")).toBeTruthy();
    expect(screen.getByText("En Depto Los Carrera 1450")).toBeTruthy();
    expect(screen.getByText("$3.500")).toBeTruthy();
    expect(screen.getByText("En Proyecto Ingeniería de Software")).toBeTruthy();

    const table = screen.getByRole("table");
    expect(within(table).getByRole("link", { name: "Depto Los Carrera 1450" })).toBeTruthy();
    expect(within(table).getByText("+$12.000")).toBeTruthy();
    expect(within(table).getByText("−$3.500")).toBeTruthy();
    // El nombre va en negrita, así que la frase queda en dos elementos
    expect(screen.getAllByText(/le pagó \$10\.000 a Martín/).length).toBeGreaterThan(0);
  });

  it("si balances-service está caído, el resto de la pantalla sigue funcionando", async () => {
    outage.balances = true;
    renderApp("/", { as: "u-martin" });
    expect((await screen.findAllByText("Saldos no disponibles por ahora")).length).toBe(3);
    expect(within(screen.getByRole("table")).getByRole("link", { name: "Depto Los Carrera 1450" })).toBeTruthy();
  });

  it("si groups-service está caído, avisa", async () => {
    outage.groups = true;
    renderApp("/", { as: "u-martin" });
    expect(await screen.findByText("groups-service no está disponible")).toBeTruthy();
  });

  it("crea un grupo y lleva a su página", async () => {
    const { user } = renderApp("/", { as: "u-martin" });
    await user.click(await screen.findByRole("button", { name: /Crear grupo/ }));
    const dialog = await screen.findByRole("dialog", { name: "Nuevo grupo" });
    const create = within(dialog).getByRole("button", { name: "Crear grupo" });
    expect((create as HTMLButtonElement).disabled).toBe(true);

    await user.type(within(dialog).getByLabelText("Nombre del grupo"), "Viaje a Pucón");
    await user.click(create);
    expect(await screen.findByRole("heading", { name: "Viaje a Pucón" })).toBeTruthy();
  });

  it("el diálogo de nuevo grupo se cierra y muestra los errores", async () => {
    const { user } = renderApp("/", { as: "u-martin" });
    await user.click(await screen.findByRole("button", { name: /Nuevo grupo/ }));
    let dialog = await screen.findByRole("dialog", { name: "Nuevo grupo" });
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: /Nuevo grupo/ }));
    dialog = await screen.findByRole("dialog", { name: "Nuevo grupo" });
    await user.type(within(dialog).getByLabelText("Nombre del grupo"), "Otro");
    outage.network = true;
    await user.click(within(dialog).getByRole("button", { name: "Crear grupo" }));
    expect(await within(dialog).findByText(/No se pudo conectar/)).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("cambia entre modo claro y oscuro", async () => {
    const { user } = renderApp("/", { as: "u-martin" });
    await user.click(await screen.findByRole("button", { name: /Modo oscuro/ }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    await user.click(screen.getByRole("button", { name: /Modo claro/ }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
