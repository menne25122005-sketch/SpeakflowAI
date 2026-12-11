using EnglishLabAI.DTOs.Certificates;

namespace EnglishLabAI.Services.Interfaces;

public interface ICertificateService
{
    Task<List<CertificateItemResponse>> GetMyCertificatesAsync(
        int userId,
        CancellationToken cancellationToken = default);

    Task<CertificateItemResponse?> GetCertificateByCodeAsync(
        string certificateCode,
        bool includeEmail,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<ClaimCertificateResponse>> EvaluateAndClaimCertificateAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken = default);

    Task<CertificateItemResponse?> TryAutoIssueCertificateAsync(
        int userId,
        int courseId,
        CancellationToken cancellationToken = default);

    Task<AdminCertificateListResponse> GetCertificatesForAdminAsync(
        string? search,
        string? status,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<CertificateItemResponse>> ChangeCertificateStatusAsync(
        int certificateId,
        string newStatus,
        int adminId,
        CancellationToken cancellationToken = default);
}
