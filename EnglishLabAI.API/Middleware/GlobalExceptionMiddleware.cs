using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace EnglishLabAI.Middleware;

public class GlobalExceptionMiddleware
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly RequestDelegate _next;
    private readonly ILogger<GlobalExceptionMiddleware> _logger;
    private readonly IHostEnvironment _environment;

    public GlobalExceptionMiddleware(
        RequestDelegate next,
        ILogger<GlobalExceptionMiddleware> logger,
        IHostEnvironment environment)
    {
        _next = next;
        _logger = logger;
        _environment = environment;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            await HandleExceptionAsync(context, ex);
        }
    }

    private async Task HandleExceptionAsync(HttpContext context, Exception exception)
    {
        var (statusCode, title, detail) = MapException(exception);

        if (statusCode >= StatusCodes.Status500InternalServerError)
        {
            _logger.LogError(exception, "Unhandled server exception at {Path} (TraceId: {TraceId})", context.Request.Path, context.TraceIdentifier);
        }
        else
        {
            _logger.LogWarning(exception, "Handled domain/client exception ({StatusCode}) at {Path}", statusCode, context.Request.Path);
        }

        if (context.Response.HasStarted)
        {
            return;
        }

        context.Response.Clear();
        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/problem+json; charset=utf-8";

        var problem = new ProblemDetails
        {
            Status = statusCode,
            Title = title,
            Detail = detail,
            Instance = context.Request.Path
        };
        problem.Extensions["traceId"] = context.TraceIdentifier;

        await context.Response.WriteAsync(JsonSerializer.Serialize(problem, JsonOptions));
    }

    private (int StatusCode, string Title, string Detail) MapException(Exception ex)
    {
        if (ex is UnauthorizedAccessException)
        {
            return (StatusCodes.Status401Unauthorized, "Không có quyền truy cập", "Bạn chưa xác thực hoặc không có quyền thực hiện thao tác này.");
        }

        if (ex is KeyNotFoundException)
        {
            return (StatusCodes.Status404NotFound, "Không tìm thấy tài nguyên", ex.Message);
        }

        if (ex is ArgumentException)
        {
            return (StatusCodes.Status400BadRequest, "Dữ liệu đầu vào không hợp lệ", ex.Message);
        }

        if (ex is DbUpdateException dbEx && IsUniqueConstraintViolation(dbEx))
        {
            return (StatusCodes.Status409Conflict, "Xung đột dữ liệu duy nhất", "Dữ liệu bị trùng lặp với bản ghi đã tồn tại trong hệ thống.");
        }

        if (ex is InvalidOperationException)
        {
            return (StatusCodes.Status400BadRequest, "Thao tác không hợp lệ", _environment.IsDevelopment() ? ex.Message : "Yêu cầu không thể thực hiện ở trạng thái hiện tại.");
        }

        return (
            StatusCodes.Status500InternalServerError,
            "Lỗi hệ thống",
            _environment.IsDevelopment()
                ? ex.Message
                : "Đã xảy ra lỗi không mong muốn. Vui lòng thử lại sau.");
    }

    private static bool IsUniqueConstraintViolation(DbUpdateException ex)
    {
        var inner = ex.InnerException;
        while (inner is not null)
        {
            if (inner is SqlException sqlEx && (sqlEx.Number == 2601 || sqlEx.Number == 2627))
            {
                return true;
            }
            inner = inner.InnerException;
        }
        return false;
    }
}
