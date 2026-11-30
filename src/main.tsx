import { ApolloProvider } from "@apollo/client/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./styles/app.css";
import App from "./App.tsx";
import { AuthProvider } from "./auth/AuthProvider";
import { apolloClient } from "./graphql/client";
import { applyTheme, getSavedTheme } from "./lib/theme";

applyTheme(getSavedTheme());
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ApolloProvider client={apolloClient}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ApolloProvider>
  </StrictMode>,
);
