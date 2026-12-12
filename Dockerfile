# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Restore & Publish ASP.NET Core 10 Web API (Render - Root Context)
# ==============================================================================
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copy csproj trước để tận dụng Docker layer cache khi restore
COPY EnglishLabAI.API/EnglishLabAI.API.csproj EnglishLabAI.API/
RUN dotnet restore EnglishLabAI.API/EnglishLabAI.API.csproj

# Copy toàn bộ mã nguồn API và publish bản Release
COPY EnglishLabAI.API/ EnglishLabAI.API/
RUN dotnet publish EnglishLabAI.API/EnglishLabAI.API.csproj \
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

# Đảm bảo thư mục wwwroot/uploads tồn tại và cấp quyền ghi cho user non-root 'app'
RUN mkdir -p /app/wwwroot/uploads/thumbnails \
             /app/wwwroot/uploads/videos \
             /app/wwwroot/uploads/resources \
    && chown -R app:app /app/wwwroot

USER app

# Render tự truyền biến môi trường PORT (mặc định 10000)
EXPOSE 10000

ENTRYPOINT ["sh", "-c", "exec dotnet EnglishLabAI.API.dll --urls http://0.0.0.0:${PORT:-10000}"]
