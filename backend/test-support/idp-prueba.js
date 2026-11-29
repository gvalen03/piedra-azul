// Proveedor de identidad de prueba: publica un JWKS y emite tokens RS256 con
// la misma forma que Keycloak (iss, aud, azp, sub, realm_access.roles).
// Solo para pruebas de sistema/aceptación en entornos sin Keycloak.
import http from "node:http";
import { generateKeyPair, exportJWK, SignJWT } from "jose";

const PORT = Number(process.env.TEST_IDP_PORT || 8081);
const REALM = "piedra-azul";
const ISSUER = `http://localhost:${PORT}/realms/${REALM}`;
const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "test-key", alg: "RS256", use: "sig" };

async function emitir({ sub, rol, minutos = 15 }) {
  return new SignJWT({ realm_access: { roles: [rol] }, azp: "piedra-azul-api", preferred_username: sub })
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer(ISSUER).setAudience("piedra-azul-api").setSubject(sub)
    .setIssuedAt().setExpirationTime(`${minutos}m`).sign(privateKey);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, ISSUER);
  if (url.pathname === `/realms/${REALM}/protocol/openid-connect/certs`) {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ keys: [jwk] }));
  }
  if (url.pathname === "/test/token") {
    const token = await emitir({ sub: url.searchParams.get("sub"), rol: url.searchParams.get("rol") });
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ access_token: token }));
  }
  res.writeHead(404); res.end();
}).listen(PORT, () => console.log(`IdP de prueba en ${ISSUER}`));
