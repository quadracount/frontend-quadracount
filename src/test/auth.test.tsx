import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { readToken } from "../graphql/session";
import { outage } from "./fakeBff";
import { renderApp } from "./renderApp";

describe("inicio de sesión y cuentas", () => {
  it("sin sesión, cualquier ruta privada lleva a Iniciar sesión", async () => {
    renderApp("/grupos/g-depto");
    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeTruthy();
  });

  it("inicia sesión, guarda el token y muestra Inicio", async () => {
    const { user } = renderApp("/login");
    await user.type(await screen.findByLabelText("Correo"), "martin@quadracount.dev");
    await user.type(screen.getByLabelText("Contraseña"), "quadra123");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("heading", { name: "Inicio" })).toBeTruthy();
    expect(readToken()).toBe("token-u-martin");
    expect(within(screen.getByRole("complementary")).getByText("Martín")).toBeTruthy();
  });

  it("muestra el error si la contraseña es incorrecta o no hay conexión", async () => {
    const { user } = renderApp("/login");
    await user.type(await screen.findByLabelText("Correo"), "martin@quadracount.dev");
    await user.type(screen.getByLabelText("Contraseña"), "mala");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("Correo o contraseña incorrectos")).toBeTruthy();

    outage.network = true;
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText(/No se pudo conectar con el servidor/)).toBeTruthy();
  });

  it("crea una cuenta nueva y entra directo", async () => {
    const { user } = renderApp("/login");
    await user.click(await screen.findByRole("link", { name: "Crear cuenta" }));
    await user.type(await screen.findByLabelText("Nombre"), "Beto");
    await user.type(screen.getByLabelText("Correo"), "beto@correo.cl");
    await user.type(screen.getByLabelText("Contraseña"), "clave-segura");
    await user.click(screen.getByRole("button", { name: "Crear cuenta" }));

    expect(await screen.findByRole("heading", { name: "Inicio" })).toBeTruthy();
    expect(await screen.findByText("Todavía no tienes grupos. Crea el primero para empezar a dividir gastos.")).toBeTruthy();
  });

  it("no deja registrar un correo que ya existe", async () => {
    const { user } = renderApp("/registro");
    await user.type(await screen.findByLabelText("Nombre"), "Otra Camila");
    await user.type(screen.getByLabelText("Correo"), "camila@quadracount.dev");
    await user.type(screen.getByLabelText("Contraseña"), "clave-segura");
    await user.click(screen.getByRole("button", { name: "Crear cuenta" }));
    expect(await screen.findByText("Ese correo ya está registrado")).toBeTruthy();

    await user.click(screen.getByRole("link", { name: "Iniciar sesión" }));
    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeTruthy();
  });

  it("con sesión, las pantallas de acceso llevan a Inicio", async () => {
    renderApp("/login", { as: "u-martin" });
    expect(await screen.findByRole("heading", { name: "Inicio" })).toBeTruthy();
  });

  it("si el token ya no sirve, vuelve a Iniciar sesión con un aviso", async () => {
    renderApp("/", { as: "u-no-existe" });
    expect(await screen.findByText("Tu sesión expiró o no es válida. Inicia sesión de nuevo.")).toBeTruthy();
    expect(readToken()).toBeNull();
  });

  it("cerrar sesión borra el token", async () => {
    const { user } = renderApp("/", { as: "u-martin" });
    await user.click(await screen.findByRole("button", { name: "Cerrar sesión" }));
    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeTruthy();
    expect(readToken()).toBeNull();
  });
});
