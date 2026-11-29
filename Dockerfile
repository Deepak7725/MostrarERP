# Free test site on Render (installation guide, "Free test site"). Same result as deploy/publish.ps1:
# the React app is built and copied into the API's wwwroot, so one container serves everything.

FROM node:24-bookworm-slim AS web
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json frontend/.npmrc ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src/backend
COPY backend/ ./
# global.json pins the developer PC's SDK band; the image's .NET 10 SDK builds the same code.
RUN rm -f global.json && dotnet publish src/Mostrar.Api -c Release -o /app
COPY --from=web /src/frontend/dist /app/wwwroot

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=api /app ./
# Runs as the image's non-root "app" user, which may write only App_Data (uploads) and logs.
RUN mkdir -p App_Data logs && chown "$APP_UID" App_Data logs
USER $APP_UID
# Render sends traffic to port 10000 through its HTTPS proxy. FORWARDEDHEADERS makes the app see the real
# visitor address (sign-in limits per person) and https (Secure cookies).
ENV ASPNETCORE_HTTP_PORTS=10000 \
    ASPNETCORE_FORWARDEDHEADERS_ENABLED=true \
    ASPNETCORE_ENVIRONMENT=Production
EXPOSE 10000
ENTRYPOINT ["dotnet", "Mostrar.Api.dll"]
