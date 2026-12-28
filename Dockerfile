# 1. Build the website
FROM node:22-alpine AS web
WORKDIR /src/web
COPY web/package*.json ./
RUN npm ci
COPY web .
RUN npm run build

# 2. Build the API
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src
COPY api/RepairBooking.Api.csproj api/
RUN dotnet restore api
COPY api api
COPY --from=web /src/api/wwwroot api/wwwroot
RUN dotnet publish api -c Release -o /app --no-restore

# 3. Keep only what is needed to run, and don't run as root
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=api /app .
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "RepairBooking.Api.dll"]
