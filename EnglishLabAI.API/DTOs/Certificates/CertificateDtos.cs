using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Certificates;

public class AdminChangeCertificateStatusRequest
{
    [Required(ErrorMessage = "Vui lòng chọn trạng thái chứng chỉ.")]
    [RegularExpression("^(Valid|Revoked)$", ErrorMessage = "Trạng thái chứng chỉ chỉ chấp nhận Valid hoặc Revoked.")]
    public string Status { get; set; } = string.Empty;
}

public class CertificateItemResponse
{
    public int CertificateId { get; set; }
    public string CertificateCode { get; set; } = string.Empty;
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string? StudentEmail { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public DateTime IssuedAt { get; set; }
    public string Status { get; set; } = "Valid";
    public string PlatformName { get; set; } = "SpeakFlow AI";
}

public class ClaimCertificateResponse
{
    public bool Issued { get; set; }
    public bool AlreadyIssued { get; set; }
    public string Message { get; set; } = string.Empty;
    public int CompletedRequiredLessons { get; set; }
    public int TotalRequiredLessons { get; set; }
    public int PassedRequiredQuizzes { get; set; }
    public int TotalRequiredQuizzes { get; set; }
    public CertificateItemResponse? Certificate { get; set; }
}

public class AdminCertificateListResponse
{
    public int TotalCertificates { get; set; }
    public int ValidCertificates { get; set; }
    public List<CertificateItemResponse> Certificates { get; set; } = new();
}
