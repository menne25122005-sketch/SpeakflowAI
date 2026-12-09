using System.ComponentModel.DataAnnotations;

namespace EnglishLabAI.Entities;

public class PaymentTransaction
{
    public int TransactionId { get; set; }

    public int OrderId { get; set; }

    [MaxLength(50)]
    public string Provider { get; set; } = string.Empty;

    [MaxLength(100)]
    public string ProviderReference { get; set; } = string.Empty;

    public decimal Amount { get; set; }

    [MaxLength(20)]
    public string Status { get; set; } = string.Empty;

    public string? RawPayload { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime? PaidAt { get; set; }

    // Navigation properties
    public Order Order { get; set; } = null!;
}
