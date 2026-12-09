using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class Order
{
    public int OrderId { get; set; }

    [MaxLength(50)]
    public string OrderCode { get; set; } = string.Empty;

    public int UserId { get; set; }

    public int CourseId { get; set; }

    public decimal TotalAmount { get; set; }

    [MaxLength(20)]
    public string Status { get; set; } = "Pending";

    [MaxLength(30)]
    public string PaymentMethod { get; set; } = "QR_Sandbox";

    [MaxLength(500)]
    public string? Note { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime? PaidAt { get; set; }

    // Navigation properties
    public User User { get; set; } = null!;
    public Course Course { get; set; } = null!;
    public ICollection<PaymentTransaction> PaymentTransactions { get; set; } = new List<PaymentTransaction>();
    public Enrollment? Enrollment { get; set; }
}
