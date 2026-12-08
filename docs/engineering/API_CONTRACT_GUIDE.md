# API Contract Guide

**Status:** Proposed baseline.

## Contract-first workflow

1. Describe the use case and authorization behavior in a feature spec.
2. Agree on route, method, request, response, error cases, pagination, and idempotency.
3. Update the OpenAPI source of truth.
4. Review contract compatibility.
5. Generate TypeScript types/client artifacts.
6. Implement backend and frontend against the same contract.
7. Add contract and integration tests.

Choose one source of truth: either OpenAPI-first files or NestJS-generated OpenAPI with disciplined review. Do not maintain conflicting hand-written schemas and generated schemas.

## API conventions

- Prefix: `/api/v1` (proposed).
- JSON request/response bodies.
- Use resource-oriented routes and consistent plural nouns.
- Use explicit DTO validation and bounded pagination.
- Use standard HTTP status codes.
- Define a consistent error envelope, for example:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Request validation failed",
  "details": [],
  "requestId": "..."
}
```

This is illustrative, not an approved schema.

## Required contract decisions per endpoint

- Authentication requirement.
- Authorization and tenant scope.
- Request schema and validation.
- Response schema.
- Error codes and status codes.
- Pagination/filter/sort behavior.
- Idempotency and concurrency behavior for writes.
- Rate limiting and abuse considerations.
- Audit/event side effects.
- OpenAPI examples.

## Frontend integration

Proposed tooling: `openapi-typescript` for generated types, `openapi-fetch` for typed HTTP access, and TanStack Query for server state. Confirm compatibility with the actual package versions before installation.

## Compatibility

- Additive optional fields are usually non-breaking.
- Removing/renaming fields, changing semantics, tightening validation, or changing authorization behavior may be breaking.
- Deprecate before removal when external clients exist.
- Generated artifacts must be reproducible and checked in or built according to the repository's chosen policy.
