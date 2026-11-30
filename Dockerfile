# Runtime image only. CI builds the jar first (./mvnw verify), so the tested artifact is exactly what ships.
FROM eclipse-temurin:25-jre

RUN groupadd --system app && useradd --system --gid app --no-create-home app
WORKDIR /app
COPY target/RuralLands-*.jar app.jar

USER app
EXPOSE 8080
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
