import { onCleanup } from "solid-js";
import { Route } from "@solidjs/router";

import { useAuth } from "./stores/auth.store.js";

import LoginPage from "./pages/auth/LoginPage.jsx";
import PacientePage from "./pages/pacientes/PacientePage.jsx";
import ProfessionalPage from "./pages/profesionales/ProfesionalPage.jsx";
import CitasPage from "./pages/citas/CitasPage.jsx";
import AdminPage from "./pages/admin/AdminPage.jsx";

import ProtectedRoute from "./components/auth/ProtectedRoute.jsx";

// Tema visual: al final para que tenga prioridad sobre los estilos de los módulos.
import "./styles/tema-piedra-azul.css";

function App() {
  const auth = useAuth();

  // La sesión se restaura antes de pintar las rutas: si se hacía en onMount,
  // ProtectedRoute veía al usuario sin sesión y lo enviaba al inicio al recargar.
  auth.restaurarSesion();

  onCleanup(() => auth.detenerControlInactividad());

  return (
    <>
      <Route
        path="/"
        component={LoginPage}
      />

      <Route
        path="/paciente"
        component={() => (
          <ProtectedRoute
            allowedRoles={[
              "PACIENTE"
            ]}
          >
            <PacientePage />
          </ProtectedRoute>
        )}
      />

      <Route
        path="/profesional"
        component={() => (
          <ProtectedRoute
            allowedRoles={[
              "MEDICO_TERAPISTA"
            ]}
          >
            <ProfessionalPage />
          </ProtectedRoute>
        )}
      />

      <Route
        path="/citas"
        component={() => (
          <ProtectedRoute
            allowedRoles={[
              "AGENDADOR"
            ]}
          >
            <CitasPage />
          </ProtectedRoute>
        )}
      />

      <Route
        path="/admin"
        component={() => (
          <ProtectedRoute
            allowedRoles={[
              "ADMINISTRADOR"
            ]}
          >
            <AdminPage />
          </ProtectedRoute>
        )}
      />
    </>
  );
}

export default App;
