# 0007: Store Embedded Lesson Documents as Object-Storage JSON

Lisensyado will replace PDF, raster-image, and external-video lesson-material previews with authored **Embedded Lesson Documents**. The document JSON is the lesson's authored source and is stored in S3-compatible object storage, while PostgreSQL owns lesson metadata and durable private **Lesson Annotation** records.

Program-wide search will load or fetch the configured lesson documents and inspect their text. This is acceptable for the initial online-first reader, but PostgreSQL must eventually own a searchable text projection if document volume or latency makes request-time loading unsuitable.
