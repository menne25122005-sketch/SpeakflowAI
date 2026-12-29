using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Reviews;

public class CourseReviewItemResponse
{
    public string ReviewId { get; set; } = string.Empty;
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public int UserId { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string? StudentEmail { get; set; }
    public int Rating { get; set; }
    public string Comment { get; set; } = string.Empty;
    public int ProgressPercentAtReview { get; set; }
    public int EditCount { get; set; }
    public bool CanEdit { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public string? AdminReply { get; set; }
    public string? AdminRepliedByName { get; set; }
    public DateTime? AdminRepliedAt { get; set; }
    public bool HasAdminReply => !string.IsNullOrWhiteSpace(AdminReply);
}

public class CourseReviewSummaryResponse
{
    public int TotalReviews { get; set; }
    public decimal AverageRating { get; set; }
    public int FiveStarCount { get; set; }
    public int FourStarCount { get; set; }
    public int ThreeStarCount { get; set; }
    public int TwoStarCount { get; set; }
    public int OneStarCount { get; set; }
    public int RepliedCount { get; set; }
}

public class StudentEligibleReviewCourseItem
{
    public int CourseId { get; set; }
    public string CourseTitle { get; set; } = string.Empty;
    public string CourseSlug { get; set; } = string.Empty;
    public string CourseLevel { get; set; } = string.Empty;
    public int ProgressPercent { get; set; }
    public string? ExistingReviewId { get; set; }
    public int? ExistingRating { get; set; }
    public int EditCount { get; set; }
    public bool CanCreate => string.IsNullOrWhiteSpace(ExistingReviewId);
    public bool CanEdit => !string.IsNullOrWhiteSpace(ExistingReviewId) && EditCount < 1;
}

public class PublicCourseReviewListResponse
{
    public CourseReviewSummaryResponse Summary { get; set; } = new();
    public CourseReviewItemResponse? MyReview { get; set; }
    public bool CanSubmitReviewForCourse { get; set; }
    public List<StudentEligibleReviewCourseItem> EligibleCourses { get; set; } = [];
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 10;
    public int TotalFilteredCount { get; set; }
    public int TotalPages { get; set; } = 1;
    public List<CourseReviewItemResponse> Items { get; set; } = [];
}

public class AdminCourseReviewListResponse
{
    public int TotalReviews { get; set; }
    public decimal AverageRating { get; set; }
    public int UnrepliedCount { get; set; }
    public int RepliedCount { get; set; }
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 10;
    public int TotalFilteredCount { get; set; }
    public int TotalPages { get; set; } = 1;
    public List<CourseReviewItemResponse> Items { get; set; } = [];
}

public class CreateCourseReviewRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Vui lòng chọn khóa học hợp lệ.")]
    public int CourseId { get; set; }

    [Range(1, 5, ErrorMessage = "Vui lòng chọn số sao đánh giá từ 1 đến 5.")]
    public int Rating { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập nội dung nhận xét.")]
    [StringLength(1000, MinimumLength = 10, ErrorMessage = "Nội dung nhận xét phải từ 10 đến 1000 ký tự.")]
    public string Comment { get; set; } = string.Empty;
}

public class UpdateCourseReviewRequest
{
    [Range(1, 5, ErrorMessage = "Vui lòng chọn số sao đánh giá từ 1 đến 5.")]
    public int Rating { get; set; }

    [Required(ErrorMessage = "Vui lòng nhập nội dung nhận xét.")]
    [StringLength(1000, MinimumLength = 10, ErrorMessage = "Nội dung nhận xét phải từ 10 đến 1000 ký tự.")]
    public string Comment { get; set; } = string.Empty;
}

public class AdminReplyCourseReviewRequest
{
    [Required(ErrorMessage = "Vui lòng nhập nội dung phản hồi.")]
    [StringLength(1000, MinimumLength = 5, ErrorMessage = "Nội dung phản hồi phải từ 5 đến 1000 ký tự.")]
    public string Reply { get; set; } = string.Empty;
}
