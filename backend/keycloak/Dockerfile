# Keycloak para producción (KAN-60): base de datos PostgreSQL externa (Neon),
# TLS terminado por la plataforma y realm piedra-azul importado al arrancar.
FROM quay.io/keycloak/keycloak:26.3.2 AS builder
ENV KC_DB=postgres \
    KC_HEALTH_ENABLED=true
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.3.2
COPY --from=builder /opt/keycloak/ /opt/keycloak/
COPY realm-piedra-azul.json /opt/keycloak/data/import/realm-piedra-azul.json
# La plataforma termina HTTPS y reenvía cabeceras X-Forwarded-*.
ENV KC_HTTP_ENABLED=true \
    KC_HTTP_PORT=8080 \
    KC_PROXY_HEADERS=xforwarded \
    JAVA_OPTS_APPEND="-XX:MaxRAMPercentage=70 -XX:+UseSerialGC"
EXPOSE 8080
ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
CMD ["start", "--optimized", "--import-realm"]
