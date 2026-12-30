using EnglishLabAI.DTOs.Certificates;

namespace EnglishLabAI.Services.Interfaces;

public interface ICertificateService
{
    Task<List<CertificateItemResponse>> GetMyCertificatesAsync(
        int userId,
        CancellationToken cancellationToken = default);

    Task<MyCertificatesDashboardResponse> GetMyCertificatesDashboardAsync(
        int userId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<StudentCourseCertificateEligibilityResponse>> GetCourseEligibilityForStudentAsync(
        int userId,
        int courseId,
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
        int? programDetailId,
        int? courseId,
        string? status,
        DateTime? fromDate,
        DateTime? toDate,
        string? search,
        int page = 1,
        int pageSize = 10,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<AdminCourseCertificateEligibilityResponse>> GetCourseEligibilityForAdminAsync(
        int? courseId,
        int? programDetailId,
        string? search,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<CertificateItemResponse>> IssueCertificateByAdminAsync(
        AdminIssueCertificateRequest request,
        int adminId,
        CancellationToken cancellationToken = default);

    Task<QuizServiceResult<CertificateItemResponse>> ChangeCertificateStatusAsync(
        int certificateId,
        string newStatus,
        string? revokeReason,
        int adminId,
        CancellationToken cancellationToken = default);
}
