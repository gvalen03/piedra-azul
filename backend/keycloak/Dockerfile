# Keycloak para producción (KAN-60): base de datos PostgreSQL externa (Neon),
# TLS terminado por la plataforma y realm piedra-azul importado al arrancar.
FROM quay.io/keycloak/keycloak:26.3.2 AS builder
ENV KC_DB=postgres \
    KC_HEALTH_ENABLED=true \
    KC_CACHE=local
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.3.2
COPY --from=builder /opt/keycloak/ /opt/keycloak/
COPY realm-piedra-azul.json /opt/keycloak/data/import/realm-piedra-azul.json
# La plataforma termina HTTPS y reenvía cabeceras X-Forwarded-*.
# JAVA_OPTS reemplaza los valores por defecto (G1GC) para usar SerialGC en 512 MB.
ENV KC_CACHE=local \
    KC_HTTP_ENABLED=true \
    KC_HTTP_PORT=8080 \
    KC_PROXY_HEADERS=xforwarded \
    JAVA_OPTS="-XX:MetaspaceSize=96M -XX:MaxMetaspaceSize=192m -XX:ReservedCodeCacheSize=48m -XX:TieredStopAtLevel=1 -XX:MaxDirectMemorySize=32m -Xss512k -XX:+UseSerialGC -XX:+ExitOnOutOfMemoryError -Dfile.encoding=UTF-8 -Djava.security.egd=file:/dev/urandom" \
    JAVA_OPTS_KC_HEAP="-XX:MaxRAMPercentage=45 -XX:InitialRAMPercentage=20" \
    QUARKUS_THREAD_POOL_MAX_THREADS=16
EXPOSE 8080
# Escucha en $PORT (lo asigna la plataforma; 8080 por defecto). KC_CACHE=local
# evita abrir puertos de clúster (7800/57800) en una sola instancia.
ENTRYPOINT ["/bin/sh", "-c", "exec /opt/keycloak/bin/kc.sh start --optimized --import-realm --http-port=${PORT:-8080}"]
