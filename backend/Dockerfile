FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY gradlew build.gradle settings.gradle ./
COPY gradle ./gradle
COPY src ./src
RUN ./gradlew --no-daemon bootJar && cp build/libs/*.jar /runary.jar

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /runary.jar /app/runary.jar
USER 10001:10001
ENV SPRING_PROFILES_ACTIVE=prod
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=55.0", "-jar", "/app/runary.jar"]
