interface BrandMascotProps {
  className?: string;
  alt?: string;
}

export function BrandMascot({
  className = "h-40 w-40",
  alt = "English Lab AI Mascot",
}: BrandMascotProps) {
  return (
    <img
      src="/mascot.svg"
      alt={alt}
      width={512}
      height={512}
      decoding="async"
      className={`select-none object-contain ${className}`}
    />
  );
}
