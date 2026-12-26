import AdminContentClient from "../AdminContentClient";

export const instant = false;

export default async function AdminContentSegmentPage({
  params,
}: {
  params: Promise<{ segments?: string[] }>;
}) {
  const resolved = await params;
  const rawSegments = Array.isArray(resolved.segments) ? resolved.segments : [];
  const routeSegments = rawSegments.map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });

  return <AdminContentClient routeSegments={routeSegments} />;
}
