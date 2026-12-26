export function lessonAssetUrl(
  lessonId: string,
  assetId: string,
  authoringPreview: boolean,
): string {
  const route = authoringPreview
    ? `/content/lessons/${encodeURIComponent(lessonId)}/assets/${encodeURIComponent(assetId)}/preview`
    : `/learning/lessons/${encodeURIComponent(lessonId)}/assets/${encodeURIComponent(assetId)}`;
  return new URL(
    route,
    process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
  ).toString();
}

export function practiceImageUrl(url: string) {
  return url.startsWith("/learning/lessons/")
    ? new URL(
        url,
        process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
      ).toString()
    : url;
}
