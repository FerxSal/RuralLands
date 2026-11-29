# CLAUDE.md — RuralLands Frontend

## 1. Project Context

This directory contains the frontend for **RuralLands**, an agricultural land property registration and AI-assisted registry application.

The frontend is a standalone Angular application communicating with a Java Spring Boot REST API.

The application has two primary user roles:

- **Landowner:** Registers agricultural land, uploads photographs, provides property information, views registration details and tracks status.
- **Registry Officer:** Reviews submitted properties, examines AI-generated analysis, verifies information and makes the final registration decision.

The AI is an assistant only. It must never automatically make the final registration decision.

## 2. Technology Stack

- Angular — latest stable version compatible with the project
- TypeScript — strict mode
- Angular standalone components (no NgModules unless specifically required)
- Angular Router
- Reactive Forms
- RxJS
- Angular HttpClient
- Leaflet for maps
- CSS / SCSS for styling
- Jasmine/Karma or the existing project test framework

Before adding dependencies, check the existing package.json and installed versions. Avoid unnecessary libraries.

## 3. Architecture Rules

Organize the application by feature, not by a flat collection of components.

Suggested structure:

src/app/
core/
services/
interceptors/
guards/
models/
shared/
components/
pipes/
directives/
features/
dashboard/
properties/
registration/
property-details/
ai-review/
officer-review/
layout/
shell/
header/
sidebar/
app.routes.ts

Rules:

- Use standalone components.
- Keep components focused and small.
- Separate UI logic from business logic.
- Use services for API communication.
- Use typed interfaces for API DTOs.
- Never use backend JPA entities directly in the frontend.
- Use Reactive Forms for forms with validation.
- Use RxJS correctly; avoid nested subscriptions.
- Prefer async pipe where appropriate.
- Unsubscribe safely when subscriptions are required.
- Do not introduce unnecessary state management libraries.
- Do not use mock data in production flows.
- Keep API integration separate from UI components.
- Avoid giant components and duplicated logic.

## 4. UI/UX Design

Create a professional, modern agricultural property registry platform.

Design direction:

- Clean, professional government/regulatory platform.
- Modern SaaS dashboard aesthetic.
- Trustworthy and minimal.
- Responsive desktop, tablet and mobile layouts.
- Clear information hierarchy.
- Consistent spacing and typography.
- Accessible contrast and keyboard navigation.
- Subtle shadows, borders and rounded corners.
- Avoid excessive animations, gradients or decorative elements.
- Avoid an outdated admin template appearance.

Use a consistent design system:

- Consistent color palette.
- Consistent button styles.
- Consistent form field styles.
- Consistent cards and tables.
- Consistent status badges.
- Consistent spacing.
- Consistent icons.

The interface should feel like a real commercial application, not a tutorial or prototype.

## 5. Application Layout

Implement a reusable application shell.

### Header

- RuralLands branding/logo.
- Current page title or breadcrumb.
- Notifications placeholder if appropriate.
- User profile menu.
- Logout option when authentication is implemented.

### Sidebar Navigation

Landowner navigation:

- Dashboard
- My Properties
- Register Property
- Profile

Registry Officer navigation:

- Officer Dashboard
- Pending Reviews
- All Properties
- AI Reviews

Navigation must be role-aware when authentication and authorization are implemented.

On mobile, use a responsive menu or drawer.

## 6. Required Features

### 6.1 Dashboard

Create a dashboard with:

- Welcome section.
- Summary cards.
- Total registered properties.
- Pending registrations.
- Approved properties.
- Properties requiring attention.
- Recent activity.
- Quick action to register new property.

Do not invent real statistics. Use API data when available, otherwise clearly identify development placeholders.

### 6.2 Property Registration

Create a multi-section registration form.

Fields:

- Property name or title.
- Property description.
- Area.
- Area unit.
- Crop type.
- Location.
- Latitude and longitude.
- Property photographs.
- Additional information.

Requirements:

- Reactive Forms.
- Required field validation.
- Numeric validation for area.
- Proper error messages.
- Image upload with preview.
- Ability to remove uploaded images.
- Drag-and-drop upload if it can be implemented cleanly.
- Map selection using Leaflet.
- Select location by clicking the map.
- Display selected coordinates.
- Responsive layout.
- Confirmation before submission when appropriate.

Do not submit fields that are not supported by the backend API without first documenting the required contract changes.

### 6.3 Property List

Create a property listing page.

Features:

- Table or responsive cards.
- Search.
- Filtering by status.
- Filtering by crop type where supported.
- Sorting.
- Pagination.
- Property summary.
- Location.
- Area.
- Registration date.
- Status badges.
- View details action.

Use server-side pagination and filtering if supported by the API.

### 6.4 Property Details

Display:

- Property information.
- Description.
- Area and units.
- Crop information.
- Location map.
- Uploaded photographs.
- Registration date.
- Current status.
- Registration history if available.
- AI review summary if available.

Use separate sections or tabs where they improve usability.

### 6.5 AI Review

Create an AI review presentation containing:

- AI summary.
- Extracted information.
- Photo analysis.
- Estimated market value, if available.
- Flags or concerns.
- Sources.
- Confidence scores.
- Uncertainty.
- Suggested status.

Suggested status values:

- READY
- NEEDS_REVIEW
- REJECT

Present AI recommendations clearly as suggestions.

Never display AI output as a final human decision.

Low confidence, missing information and warnings must be visible to the user.

### 6.6 Registry Officer Review

Create an officer review interface.

Features:

- Pending review queue.
- Property details.
- Photograph viewer.
- Map.
- AI analysis.
- Flags and warnings.
- Sources.
- Decision controls.
- Reviewer comments.
- Approve, reject or request additional information, only if these actions are supported by the backend.

The officer must be able to review the AI recommendation and independently make the final decision.

Require confirmation for consequential decisions such as rejection.

## 7. API Integration

The frontend communicates with the Spring Boot backend through REST APIs.

Rules:

- Use Angular HttpClient.
- Use typed request and response DTOs.
- Centralize API base URL configuration.
- Use environment configuration for development and production.
- Create dedicated API services per feature.
- Handle loading, success and error states.
- Display meaningful API error messages.
- Handle HTTP 400, 401, 403, 404, 409 and 500 appropriately.
- Do not hardcode API URLs throughout components.
- Do not invent backend endpoints.
- Before implementing an API integration, inspect the backend controllers, DTOs and API contract.
- If an endpoint is missing, document the gap rather than silently inventing an API.
- Use the existing ProblemDetail error response format where provided.

## 8. Security

- Do not store secrets in the frontend.
- Never trust frontend validation alone.
- Backend authorization is authoritative.
- Do not expose sensitive information unnecessarily.
- Implement authentication according to the actual backend security configuration.
- Do not invent authentication flows before checking the backend.
- Protect officer routes when role-based authorization is available.
- Avoid displaying sensitive information in logs.

## 9. Maps and Location

Use Leaflet for property location visualization.

Requirements:

- Display property location.
- Allow selecting location during registration.
- Display selected marker.
- Allow moving the marker.
- Display coordinates.
- Provide sensible default map behavior.
- Ensure maps resize correctly within responsive layouts.
- Keep map functionality isolated in reusable components.

Do not hardcode a production map provider or API key.

## 10. Coding Standards

- Use strict TypeScript.
- Avoid `any`.
- Prefer interfaces and types for DTOs.
- Use descriptive names.
- Avoid duplicated code.
- Keep templates readable.
- Avoid overly complex inline expressions.
- Use reusable components for repeated UI patterns.
- Follow Angular best practices for the installed Angular version.
- Use signals only where they fit naturally with the project's Angular version and architecture; do not unnecessarily mix state paradigms.
- Prefer RxJS for asynchronous API workflows.
- Do not use nested subscriptions.
- Keep business rules out of templates.

## 11. Testing

Write tests for:

- Components.
- Services.
- Form validation.
- Registration workflow.
- API error handling.
- Property filtering.
- AI review rendering.
- Officer decision workflow.

Do not delete or weaken tests to make the build pass.

Run frontend tests and build after completing each feature.

## 12. Development Workflow

Before starting any task:

1. Inspect the existing frontend.
2. Read this CLAUDE.md.
3. Check the existing backend API and DTOs when integration is required.
4. Understand the current implementation.
5. Propose a small implementation plan.
6. Implement one feature at a time.
7. Run tests.
8. Run the production build.
9. Summarize changed files and remaining work.

Do not rewrite the entire application for a small feature.

Do not modify backend code unless explicitly requested or the frontend task requires an agreed API change.

## 13. Definition of Done

A feature is complete only when:

- The implementation is working.
- The UI is responsive.
- Loading and error states are handled.
- Validation is implemented.
- API contracts are respected.
- Tests have been executed.
- The Angular production build passes.
- No unexplained mock data remains in production flows.

## 14. How to Work With the User

The user is a senior Java/backend developer and is building the frontend while learning and reviewing Angular.

When making architectural decisions:

- Explain briefly why a particular Angular approach is used.
- Avoid overengineering.
- Prefer practical production-grade solutions.
- Explain important component/service boundaries.
- Keep implementations understandable to a Java/Spring developer.

Do not generate the entire frontend in one massive operation.

Build the application incrementally, feature by feature.
