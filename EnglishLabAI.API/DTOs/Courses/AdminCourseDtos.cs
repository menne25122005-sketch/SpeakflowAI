using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http;

namespace EnglishLabAI.DTOs.Courses;

public class AdminCourseListItemResponse
{
    public int CourseId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Level { get; set; } = string.Empty;
    public int? ProgramDetailId { get; set; }
    public string? ProgramCode { get; set; }
    public string? ProgramName { get; set; }
    public decimal Price { get; set; }
    public string? ThumbnailUrl { get; set; }
    public string Status { get; set; } = string.Empty;
    public int SectionCount { get; set; }
    public int LessonCount { get; set; }
    public int EnrollmentCount { get; set; }
    public int EnrolledCount { get; set; }
    public int CompletedCount { get; set; }
    public int InProgressCount { get; set; }
    public bool CertificateEnabled { get; set; } = true;
    public DateTime CreatedAt { get; set; }
}

public class AdminCourseDetailResponse
{
    public int CourseId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Objectives { get; set; }
    public string Level { get; set; } = string.Empty;
    public int? ProgramDetailId { get; set; }
    public string? ProgramCode { get; set; }
    public string? ProgramName { get; set; }
    public decimal Price { get; set; }
    public string? ThumbnailUrl { get; set; }
    public string? PreviewVideoType { get; set; }
    public string? PreviewVideoUrl { get; set; }
    public string Status { get; set; } = string.Empty;
    public bool CertificateEnabled { get; set; } = true;
    public int MinCompletionPercent { get; set; } = 100;
    public bool RequireFinalQuizPass { get; set; } = true;
    public string? CertificateTitle { get; set; }
    public string? CertificateTemplateUrl { get; set; }
    public string? CertificateSignerName { get; set; }
    public int TotalDurationSeconds { get; set; }
    public int EnrolledCount { get; set; }
    public int CompletedCount { get; set; }
    public int InProgressCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class AdminCourseCertificateConfigResponse
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public int TotalDurationSeconds { get; set; }
    public bool HasActiveQuizzes { get; set; }
    public bool CertificateEnabled { get; set; } = true;
    public int MinCompletionPercent { get; set; } = 100;
    public bool RequireFinalQuizPass { get; set; } = true;
    public string? CertificateTitle { get; set; }
    public string? CertificateTemplateUrl { get; set; }
    public string? CertificateSignerName { get; set; }

    // Cấu hình câu chữ động lưu trong App_Data/certificate-templates.json
    public string HeadingEn { get; set; } = "CERTIFICATE OF COMPLETION";
    public string HeadingVi { get; set; } = "CHỨNG NHẬN HOÀN THÀNH KHÓA HỌC";
    public string IntroText { get; set; } = "Trân trọng chứng nhận học viên";
    public string CompletionText { get; set; } = "Đã hoàn thành xuất sắc chương trình đào tạo trực tuyến của khóa học";
    public string SignerName { get; set; } = "TS. Lê Quang Huy";
    public string SignerTitle { get; set; } = "GIÁM ĐỐC ĐÀO TẠO · ENGLISH LAB AI";
    public bool ShowQrCode { get; set; } = true;
    public int NextCertificateSequenceNumber { get; set; }
    public string NextCertificateNumber { get; set; } = string.Empty;

    // Cấu hình trọng số & thang xếp loại tốt nghiệp (App_Data/course-grading-config.json)
    public string GradingScale { get; set; } = "Scale100";
    public string GradingScaleLabel { get; set; } = "Thang điểm 100 (A, B, C, D)";
    public int IssuedCertificateCount { get; set; }
    public bool IsGradingScaleLocked { get; set; }
    public int ProgressWeightPercent { get; set; } = 20;
    public int ProcessExamWeightPercent { get; set; } = 30;
    public int FinalExamWeightPercent { get; set; } = 50;
    public decimal GradeAMinScore { get; set; } = 85m;
    public decimal GradeBMinScore { get; set; } = 75m;
    public decimal GradeCMinScore { get; set; } = 65m;
    public decimal GradeDMinScore { get; set; } = 50m;
    public bool ShowGradeOnCertificate { get; set; } = true;
}

public class AdminUpdateCourseCertificateConfigRequest
{
    public bool CertificateEnabled { get; set; } = true;

    [Range(1, 100, ErrorMessage = "Tỷ lệ hoàn thành bài học tối thiểu phải từ 1% đến 100%.")]
    public int MinCompletionPercent { get; set; } = 100;

    public bool RequireFinalQuizPass { get; set; } = true;

    [StringLength(200, ErrorMessage = "Tiêu đề chứng chỉ không được vượt quá 200 ký tự.")]
    public string? CertificateTitle { get; set; }

    [StringLength(500, ErrorMessage = "Đường dẫn phôi nền chứng chỉ không được vượt quá 500 ký tự.")]
    public string? CertificateTemplateUrl { get; set; }

    [StringLength(120, ErrorMessage = "Tên người ký xác nhận không được vượt quá 120 ký tự.")]
    public string? CertificateSignerName { get; set; }

    [StringLength(150, ErrorMessage = "Tiêu đề tiếng Anh không được vượt quá 150 ký tự.")]
    public string? HeadingEn { get; set; }

    [StringLength(200, ErrorMessage = "Tiêu đề tiếng Việt không được vượt quá 200 ký tự.")]
    public string? HeadingVi { get; set; }

    [StringLength(250, ErrorMessage = "Lời dẫn học viên không được vượt quá 250 ký tự.")]
    public string? IntroText { get; set; }

    [StringLength(350, ErrorMessage = "Nội dung hoàn thành không được vượt quá 350 ký tự.")]
    public string? CompletionText { get; set; }

    [StringLength(120, ErrorMessage = "Tên người ký không được vượt quá 120 ký tự.")]
    public string? SignerName { get; set; }

    [StringLength(180, ErrorMessage = "Chức danh người ký không được vượt quá 180 ký tự.")]
    public string? SignerTitle { get; set; }

    public bool? ShowQrCode { get; set; }

    [StringLength(30, ErrorMessage = "Thang điểm đánh giá không hợp lệ.")]
    public string? GradingScale { get; set; }

    [Range(0, 100, ErrorMessage = "Trọng số tiến độ học phải từ 0% đến 100%.")]
    public int? ProgressWeightPercent { get; set; }

    [Range(0, 100, ErrorMessage = "Trọng số thi quá trình phải từ 0% đến 100%.")]
    public int? ProcessExamWeightPercent { get; set; }

    [Range(0, 100, ErrorMessage = "Trọng số thi cuối khóa phải từ 0% đến 100%.")]
    public int? FinalExamWeightPercent { get; set; }

    [Range(0.5, 990, ErrorMessage = "Mốc điểm Loại A nằm ngoài phạm vi hợp lệ.")]
    public decimal? GradeAMinScore { get; set; }

    [Range(0.5, 990, ErrorMessage = "Mốc điểm Loại B nằm ngoài phạm vi hợp lệ.")]
    public decimal? GradeBMinScore { get; set; }

    [Range(0.5, 990, ErrorMessage = "Mốc điểm Loại C nằm ngoài phạm vi hợp lệ.")]
    public decimal? GradeCMinScore { get; set; }

    [Range(0.5, 990, ErrorMessage = "Mốc điểm Loại D nằm ngoài phạm vi hợp lệ.")]
    public decimal? GradeDMinScore { get; set; }

    public bool? ShowGradeOnCertificate { get; set; }
}

public class AdminUploadCertificateTemplateResponse
{
    public int CourseId { get; set; }
    public string CertificateTemplateUrl { get; set; } = string.Empty;
    public long FileSizeBytes { get; set; }
}

public class AdminCloneCourseResponse
{
    public int Id { get; set; }
    public int CourseId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Status { get; set; } = "Draft";
    public int ClonedSectionCount { get; set; }
    public int ClonedLessonCount { get; set; }
}

public class AdminUpsertCourseRequest
{
    [Required(ErrorMessage = "Vui lòng nhập tên khóa học.")]
    [StringLength(200, MinimumLength = 3, ErrorMessage = "Tên khóa học phải từ 3 đến 200 ký tự.")]
    public string Title { get; set; } = string.Empty;

    [StringLength(220, ErrorMessage = "Slug không được vượt quá 220 ký tự.")]
    public string? Slug { get; set; }

    public string? Description { get; set; }
    public string? Objectives { get; set; }

    [Required(ErrorMessage = "Vui lòng chọn trình độ.")]
    [StringLength(50, ErrorMessage = "Trình độ không được vượt quá 50 ký tự.")]
    public string Level { get; set; } = "Beginner";

    public int? ProgramDetailId { get; set; }

    [Range(0, 100000000, ErrorMessage = "Giá bán phải lớn hơn hoặc bằng 0.")]
    public decimal Price { get; set; } = 0m;

    [StringLength(500, ErrorMessage = "Đường dẫn ảnh không được vượt quá 500 ký tự.")]
    public string? ThumbnailUrl { get; set; }

    public IFormFile? ThumbnailFile { get; set; }

    [StringLength(20)]
    public string? PreviewVideoType { get; set; }

    [StringLength(500, ErrorMessage = "Đường dẫn video không được vượt quá 500 ký tự.")]
    public string? PreviewVideoUrl { get; set; }

    public IFormFile? PreviewVideoFile { get; set; }

    [Required(ErrorMessage = "Vui lòng chọn trạng thái.")]
    [RegularExpression("^(Draft|Published|Hidden)$", ErrorMessage = "Trạng thái khóa học không hợp lệ.")]
    public string Status { get; set; } = "Draft";

    public bool? CertificateEnabled { get; set; }

    [Range(1, 100, ErrorMessage = "Tỷ lệ hoàn thành bài học tối thiểu phải từ 1% đến 100%.")]
    public int? MinCompletionPercent { get; set; }

    public bool? RequireFinalQuizPass { get; set; }

    [StringLength(200, ErrorMessage = "Tiêu đề chứng chỉ không được vượt quá 200 ký tự.")]
    public string? CertificateTitle { get; set; }

    [StringLength(500, ErrorMessage = "Đường dẫn ảnh nền phôi chứng chỉ không được vượt quá 500 ký tự.")]
    public string? CertificateTemplateUrl { get; set; }

    [StringLength(120, ErrorMessage = "Tên người ký không được vượt quá 120 ký tự.")]
    public string? CertificateSignerName { get; set; }
}

public class AdminChangeCourseStatusRequest
{
    [Required(ErrorMessage = "Vui lòng chọn trạng thái.")]
    [RegularExpression("^(Draft|Published|Hidden)$", ErrorMessage = "Trạng thái khóa học không hợp lệ.")]
    public string Status { get; set; } = string.Empty;
}

public class AdminCourseContentResponse
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseStatus { get; set; } = string.Empty;
    public bool HasEnrollments { get; set; }
    public int EnrolledCount { get; set; }
    public int CompletedCount { get; set; }
    public int InProgressCount { get; set; }
    public int ActiveCountedLessonsCount { get; set; }
    public List<AdminSectionItemResponse> Sections { get; set; } = new();
}

public class AdminSectionItemResponse
{
    public int SectionId { get; set; }
    public int CourseId { get; set; }
    public string Title { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public bool HasProgressRecords { get; set; }
    public List<AdminLessonItemResponse> Lessons { get; set; } = new();
}

public class AdminLessonItemResponse
{
    public int LessonId { get; set; }
    public int SectionId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Objectives { get; set; }
    public string VideoSourceType { get; set; } = string.Empty;
    public string? VideoUrl { get; set; }
    public int DurationSeconds { get; set; }
    public int SortOrder { get; set; }
    public bool IsPreview { get; set; }
    public bool IsCountedForProgress { get; set; }
    public bool IsActive { get; set; }
    public bool HasProgressRecords { get; set; }
    public int ResourceCount { get; set; }
    public int QuestionCount { get; set; }
    public List<AdminResourceItemResponse> Resources { get; set; } = new();
}

public class AdminResourceItemResponse
{
    public int ResourceId { get; set; }
    public int LessonId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string FileUrl { get; set; } = string.Empty;
    public string ResourceType { get; set; } = string.Empty;
    public long? FileSizeBytes { get; set; }
}

public class AdminSectionOptionDto
{
    public int SectionId { get; set; }
    public string Title { get; set; } = string.Empty;
}

public class AdminSectionDetailResponse
{
    public int SectionId { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
}

public class AdminUpsertSectionRequest
{
    [Required(ErrorMessage = "Vui lòng nhập tên chương.")]
    [StringLength(200, ErrorMessage = "Tên chương không vượt quá 200 ký tự.")]
    public string Title { get; set; } = string.Empty;

    [Range(1, 9999, ErrorMessage = "Thứ tự phải >= 1.")]
    public int SortOrder { get; set; } = 1;

    public bool IsActive { get; set; } = true;
}

public class AdminLessonDetailResponse
{
    public int LessonId { get; set; }
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public int SectionId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Objectives { get; set; }
    public string? TranscriptText { get; set; }
    public string VideoSourceType { get; set; } = string.Empty;
    public string? VideoUrl { get; set; }
    public int DurationSeconds { get; set; }
    public int SortOrder { get; set; }
    public bool IsPreview { get; set; }
    public bool IsCountedForProgress { get; set; }
    public bool IsActive { get; set; }
    public bool IsStructureLocked { get; set; }
    public int QuestionCount { get; set; }
    public List<AdminSectionOptionDto> AvailableSections { get; set; } = new();
}

public class AdminUpsertLessonRequest
{
    [Required(ErrorMessage = "Vui lòng chọn chương.")]
    [Range(1, int.MaxValue, ErrorMessage = "Chương học không hợp lệ.")]
    public int SectionId { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập tên bài học.")]
    [StringLength(200, ErrorMessage = "Tên bài học không vượt quá 200 ký tự.")]
    public string Title { get; set; } = string.Empty;

    public string? Description { get; set; }
    public string? Objectives { get; set; }
    public string? TranscriptText { get; set; }

    [Required(ErrorMessage = "Vui lòng chọn nguồn video.")]
    [RegularExpression("^(Upload|YouTube|ExternalUrl)$", ErrorMessage = "Loại nguồn video không hợp lệ.")]
    public string VideoSourceType { get; set; } = "YouTube";

    [StringLength(500, ErrorMessage = "Đường dẫn video không được vượt quá 500 ký tự.")]
    public string? VideoUrl { get; set; }

    public IFormFile? VideoFile { get; set; }

    [Range(0, 86400, ErrorMessage = "Thời lượng video tính theo giây không hợp lệ.")]
    public int DurationSeconds { get; set; } = 0;

    [Range(1, 9999, ErrorMessage = "Thứ tự phải >= 1.")]
    public int SortOrder { get; set; } = 1;

    public bool IsPreview { get; set; } = false;
    public bool IsCountedForProgress { get; set; } = true;
    public bool IsActive { get; set; } = true;
}

public class AdminCreateResourceRequest
{
    [Required(ErrorMessage = "Vui lòng nhập tên hiển thị tài liệu.")]
    [StringLength(255, ErrorMessage = "Tên tài liệu không vượt quá 255 ký tự.")]
    public string FileName { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng chọn loại tài liệu.")]
    [RegularExpression("^(PDF|DOCX|PPTX|TXT|Link)$", ErrorMessage = "Loại tài liệu không hợp lệ.")]
    public string ResourceType { get; set; } = "PDF";

    [StringLength(500, ErrorMessage = "Đường dẫn tài liệu không vượt quá 500 ký tự.")]
    public string? ExternalUrl { get; set; }

    public IFormFile? ResourceFile { get; set; }
}
