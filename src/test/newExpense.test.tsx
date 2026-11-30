import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { outage, received } from "./fakeBff";
import { renderApp } from "./renderApp";

const TEXT =
  "Compré mercadería y útiles de aseo por 45 lucas, Diego pone 5 lucas menos porque no come carne y el resto en partes iguales";

const openNewExpense = () => renderApp("/grupos/g-depto/nuevo-gasto", { as: "u-martin" });

function sentExpense() {
  const call = received.find((r) => r.operationName === "CreateExpense");
  return call?.variables.input as { source: string; amount: number; shares: { amount: number }[] };
}

describe("Nuevo gasto", () => {
  it("interpreta el texto libre, muestra el borrador y lo guarda como ASSISTANT", async () => {
    const { user } = openNewExpense();
    await user.type(await screen.findByLabelText("Cuéntalo como se lo dirías a tus compañeros"), TEXT);
    await user.click(screen.getByRole("button", { name: /Interpretar/ }));

    expect(await screen.findByText("Diego paga $5.000 menos que el resto")).toBeTruthy();
    expect(screen.getByText("($45.000 + $5.000) ÷ 4 = $12.500 por persona")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Guardar gasto" }));
    expect(await screen.findByRole("heading", { name: "Depto Los Carrera 1450" })).toBeTruthy();
    expect(sentExpense()).toMatchObject({ source: "ASSISTANT", amount: 45000 });
  });

  it("Ctrl+Enter también interpreta, y Descartar borra el borrador", async () => {
    const { user } = openNewExpense();
    const box = await screen.findByLabelText("Cuéntalo como se lo dirías a tus compañeros");
    await user.type(box, TEXT);
    await user.keyboard("{Control>}{Enter}{/Control}");
    await screen.findByText("Diego paga $5.000 menos que el resto");

    await user.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.queryByText("Diego paga $5.000 menos que el resto")).toBeNull();
  });

  it("muestra el error si el texto no se entiende", async () => {
    const { user } = openNewExpense();
    await user.type(await screen.findByLabelText("Cuéntalo como se lo dirías a tus compañeros"), "compré pan");
    await user.click(screen.getByRole("button", { name: /Interpretar/ }));
    expect(await screen.findByText("No encontré el monto total")).toBeTruthy();
  });

  it("Ajustar a mano pasa el borrador al formulario y lo guarda", async () => {
    const { user } = openNewExpense();
    await user.type(await screen.findByLabelText("Cuéntalo como se lo dirías a tus compañeros"), TEXT);
    await user.click(screen.getByRole("button", { name: /Interpretar/ }));
    await user.click(await screen.findByRole("button", { name: "Ajustar a mano" }));

    expect((screen.getByLabelText("Descripción") as HTMLInputElement).value).toBe("Mercadería y útiles de aseo");
    const inputs = within(screen.getByRole("group", { name: "División" })).getAllByRole(
      "textbox",
    ) as HTMLInputElement[];
    expect(inputs.map((input) => input.value)).toEqual(["12500", "12500", "12500", "7500"]);

    // Si las partes no suman el total, no se puede guardar
    await user.clear(inputs[3]);
    await user.type(inputs[3], "1");
    expect(screen.getByText(/no cuadra con el monto/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Guardar gasto" }) as HTMLButtonElement).disabled).toBe(true);

    await user.clear(inputs[3]);
    await user.type(inputs[3], "7500");
    await user.click(screen.getByRole("button", { name: "Guardar gasto" }));
    await screen.findByRole("heading", { name: "Depto Los Carrera 1450" });
    expect(sentExpense()).toMatchObject({ source: "ASSISTANT" });
  });

  it("el formulario divide en partes iguales y guarda como MANUAL", async () => {
    const { user } = openNewExpense();
    await user.click(await screen.findByRole("tab", { name: "Formulario" }));
    await user.type(screen.getByLabelText("Descripción"), "Internet noviembre");
    await user.type(screen.getByLabelText("Monto total"), "24000");
    await user.selectOptions(screen.getByLabelText("Pagó"), "u-camila");
    expect(screen.getByText(/cuadra con el monto/)).toBeTruthy();

    // "Montos a mano" parte de la división en partes iguales
    await user.click(screen.getByRole("button", { name: "Montos a mano" }));
    await user.click(screen.getByRole("button", { name: "Partes iguales" }));

    await user.click(screen.getByRole("button", { name: "Guardar gasto" }));
    await screen.findByRole("heading", { name: "Depto Los Carrera 1450" });
    expect(sentExpense()).toMatchObject({
      source: "MANUAL",
      amount: 24000,
      shares: [{ amount: 6000 }, { amount: 6000 }, { amount: 6000 }, { amount: 6000 }],
    });
  });

  it("muestra el error si no se puede guardar", async () => {
    const { user } = openNewExpense();
    await user.click(await screen.findByRole("tab", { name: "Formulario" }));
    await user.type(screen.getByLabelText("Descripción"), "Pan");
    await user.type(screen.getByLabelText("Monto total"), "1000");
    outage.groups = true;
    await user.click(screen.getByRole("button", { name: "Guardar gasto" }));
    expect(await screen.findByText("groups-service no está disponible")).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Texto libre" }));
  });

  it("un grupo que no existe muestra Grupo no encontrado", async () => {
    renderApp("/grupos/g-nada/nuevo-gasto", { as: "u-martin" });
    expect(await screen.findByRole("heading", { name: "Grupo no encontrado" })).toBeTruthy();
  });
});
