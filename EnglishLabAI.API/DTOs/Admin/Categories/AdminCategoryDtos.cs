using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.DTOs.Admin.Categories;

public class CategoryDetailItemResponse
{
    public int CategoryDetailId { get; set; }
    public int CategoryId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Value { get; set; }
    public string? Description { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class CategoryItemResponse
{
    public int CategoryId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; }
    public int DetailCount { get; set; }
    public int ActiveDetailCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class CategoryWithDetailsResponse : CategoryItemResponse
{
    public IReadOnlyList<CategoryDetailItemResponse> Details { get; set; } = [];
}

public class AdminCategoryListResponse
{
    public int TotalCategories { get; set; }
    public int ActiveCategories { get; set; }
    public int TotalDetails { get; set; }
    public int ActiveDetails { get; set; }
    public IReadOnlyList<CategoryItemResponse> Items { get; set; } = [];
}

public class AdminCategoryDetailListResponse
{
    public CategoryItemResponse Category { get; set; } = null!;
    public int TotalItems { get; set; }
    public IReadOnlyList<CategoryDetailItemResponse> Items { get; set; } = [];
}

public class SaveCategoryRequest
{
    [Required(ErrorMessage = "Vui lòng nhập mã danh mục.")]
    [MaxLength(50, ErrorMessage = "Mã danh mục tối đa 50 ký tự.")]
    public string Code { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng nhập tên danh mục.")]
    [MaxLength(150, ErrorMessage = "Tên danh mục tối đa 150 ký tự.")]
    public string Name { get; set; } = string.Empty;

    [MaxLength(2000, ErrorMessage = "Mô tả tối đa 2000 ký tự.")]
    public string? Description { get; set; }

    [Range(0, 100000, ErrorMessage = "Thứ tự hiển thị phải từ 0 đến 100000.")]
    public int SortOrder { get; set; }

    public bool IsActive { get; set; } = true;
}

public class SaveCategoryDetailRequest
{
    [Required(ErrorMessage = "Vui lòng nhập mã danh mục chi tiết.")]
    [MaxLength(50, ErrorMessage = "Mã chi tiết tối đa 50 ký tự.")]
    public string Code { get; set; } = string.Empty;

    [Required(ErrorMessage = "Vui lòng nhập tên danh mục chi tiết.")]
    [MaxLength(150, ErrorMessage = "Tên chi tiết tối đa 150 ký tự.")]
    public string Name { get; set; } = string.Empty;

    [MaxLength(200, ErrorMessage = "Giá trị cấu hình tối đa 200 ký tự.")]
    public string? Value { get; set; }

    [MaxLength(2000, ErrorMessage = "Mô tả tối đa 2000 ký tự.")]
    public string? Description { get; set; }

    [Range(0, 100000, ErrorMessage = "Thứ tự hiển thị phải từ 0 đến 100000.")]
    public int SortOrder { get; set; }

    public bool IsActive { get; set; } = true;
}

public class ToggleCategoryStatusRequest
{
    public bool? IsActive { get; set; }
}
