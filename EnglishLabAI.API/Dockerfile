# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Restore & Publish ASP.NET Core 10 Web API (Root Directory = EnglishLabAI.API)
# ==============================================================================
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY EnglishLabAI.API.csproj ./
RUN dotnet restore EnglishLabAI.API.csproj

COPY . ./
RUN dotnet publish EnglishLabAI.API.csproj \
    -c Release \
    -o /app/publish \
    --no-restore

# ==============================================================================
# Stage 2: Runtime gọn nhẹ cho Render Web Service
# ==============================================================================
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

ENV ASPNETCORE_ENVIRONMENT=Production
ENV DOTNET_EnableDiagnostics=0

COPY --from=build /app/publish ./

RUN mkdir -p /app/wwwroot/uploads/thumbnails \
             /app/wwwroot/uploads/videos \
             /app/wwwroot/uploads/resources \
    && chown -R app:app /app/wwwroot

USER app

EXPOSE 10000

ENTRYPOINT ["sh", "-c", "exec dotnet EnglishLabAI.API.dll --urls http://0.0.0.0:${PORT:-10000}"]
