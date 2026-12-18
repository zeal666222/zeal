import { MAJOR_ARCANA_IMAGES } from "@/lib/tarot/deck";

export function TarotCardArt({
  src, alt, sizes, lazy, reversed,
}: {
  src: string;
  alt: string;
  sizes: string;
  lazy?: boolean;
  reversed?: boolean;
}) {
  // The Lovers master has a different size and aspect ratio from the rest.
  const isLovers = src === MAJOR_ARCANA_IMAGES["major-6"];
  const width = isLovers ? 768 : 1024;
  const height = isLovers ? 1376 : 1792;
  const base = src.slice(0, -".png".length);
  const srcSet = [160, 320, 640, width].map((size) => `${base}-${size}.webp ${size}w`).join(", ");

  return (
    <picture className="block h-full">
      <source type="image/webp" srcSet={srcSet} sizes={sizes} />
      {/* Legacy PNG for clients without WebP. The frame owns the displayed aspect ratio. */}
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={lazy ? "lazy" : "eager"}
        fetchPriority={lazy ? undefined : "high"}
        decoding={lazy ? "async" : "sync"}
        className="w-full h-full object-cover"
        style={reversed ? { transform: "rotate(180deg)" } : undefined}
      />
    </picture>
  );
}
