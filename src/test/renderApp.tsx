import { ApolloProvider } from "@apollo/client/react";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App";
import { AuthProvider } from "../auth/AuthProvider";
import { apolloClient } from "../graphql/client";
import { saveToken } from "../graphql/session";

/** Monta la app completa en una ruta, opcionalmente con la sesión de un usuario. */
export function renderApp(path = "/", options: { as?: string } = {}) {
  if (options.as) saveToken(`token-${options.as}`);
  window.history.pushState({}, "", path);
  const user = userEvent.setup();
  const view = render(
    <ApolloProvider client={apolloClient}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ApolloProvider>,
  );
  return { user, ...view };
}
