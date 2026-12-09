# Internship Project Requirements

# IT Asset Management Register

**Project Type:** Full-Stack Web Application\
**Project Level:** Intermediate\
**Duration:** 4 Weeks\
**Development Approach:** AI-Assisted Development using Claude Code

------------------------------------------------------------------------

## 1. Project Overview

### 1.1 Objective

Develop a centralized IT Asset Management Register that enables an
organization to maintain, monitor and manage its IT assets throughout
their lifecycle.

The application should provide complete visibility into asset
procurement, allocation, ownership, location, warranty, maintenance,
transfers and retirement.

The application must be developed using Claude Code as the primary
AI-assisted development tool.

### 1.2 Business Goals

-   Maintain a centralized IT asset inventory.
-   Track asset ownership and employee assignments.
-   Monitor asset locations and departments.
-   Maintain procurement and warranty information.
-   Track asset allocation, return and transfer history.
-   Record repair and maintenance activities.
-   Monitor asset lifecycle and depreciation.
-   Generate operational and management reports.
-   Maintain a complete audit trail of asset activities.

## 2. Technology Stack

  Layer                      Technology
  -------------------------- -------------------
  Frontend                   Next.js
  Programming Language       TypeScript
  Backend                    NestJS
  Database                   PostgreSQL
  ORM                        Prisma
  CSS Framework              Tailwind CSS
  UI Components              shadcn/ui
  Authentication             JWT
  API Architecture           REST API
  API Documentation          Swagger / OpenAPI
  Version Control            Git + GitHub
  AI Development Assistant   Claude Code

**Restrictions:** - No external AI API integrations. - No external LLM
API keys. - No paid third-party AI services. - Claude Code must be used
for development assistance.

## 3. User Roles and Permissions

The application must support role-based access control.

### 3.1 Super Admin

-   Manage users and roles.
-   Manage organization settings.
-   Manage departments and locations.
-   View and manage all assets.
-   Access all reports.
-   View audit logs.
-   Configure asset categories and statuses.

### 3.2 Asset Manager

-   Register new assets.
-   Update asset information.
-   Allocate assets to employees.
-   Process asset returns.
-   Transfer assets between employees or locations.
-   Manage warranties and maintenance.
-   View asset reports.
-   Manage asset lifecycle.

### 3.3 IT Support

-   View assigned assets.
-   Update maintenance records.
-   Record repair activities.
-   Update asset condition.
-   View asset assignment details.

### 3.4 Department Manager

-   View assets assigned to their department.
-   Review and approve allocation or transfer requests where approval is
    enabled.
-   View department-level reports.

### 3.5 Employee

-   View assets assigned to them.
-   View asset details.
-   Raise maintenance or repair requests.
-   View assignment history.
-   Acknowledge asset allocation and return.

## 4. Functional Requirements

### Module 1: Authentication and User Management

**Requirements:** - User login and logout. - Secure password storage. -
User creation and management. - Role assignment. - User activation and
deactivation. - Employee profile management. - Department mapping. -
Password change functionality. - Role-based page and API access.

**Acceptance Criteria:** - Users must only access features permitted by
their roles. - Inactive users must not be allowed to log in. - Passwords
must never be stored in plain text.

### Module 2: Dashboard

Develop a dashboard displaying an overview of the organization's IT
assets.

**Dashboard Metrics:** - Total assets. - Available assets. - Assigned
assets. - Under-maintenance assets. - Retired assets. - Lost or damaged
assets. - Assets nearing warranty expiry. - Assets with expired
warranties. - Assets by category. - Assets by department. - Assets by
location.

**Visualizations:** - Asset distribution by category. - Asset
distribution by department. - Asset status overview. - Monthly asset
procurement. - Warranty expiry overview.

### Module 3: Asset Category Management

Allow administrators to create and manage asset categories.

**Default Categories:** - Laptop. - Desktop. - Monitor. - Printer. -
Server. - Network Switch. - Router. - Firewall. - Storage Device. -
Mobile Phone. - Tablet. - UPS. - Accessories. - Software License. -
Other.

**Requirements:** - Create, edit and deactivate categories. - Add
category descriptions. - Configure category-specific fields where
appropriate. - Prevent deletion of categories associated with existing
assets.

### Module 4: Asset Registration

This is the core module of the application.

Allow asset managers to register and maintain IT assets.

**Asset Information:**

  Field                 Description
  --------------------- -------------------------------------------------
  Asset ID              Unique system-generated identifier
  Asset Tag             Unique organizational asset tag
  Asset Name            Name of the asset
  Category              Asset category
  Manufacturer          Brand or manufacturer
  Model                 Model number
  Serial Number         Manufacturer serial number
  Description           Asset description
  Purchase Date         Date of procurement
  Purchase Cost         Purchase price
  Vendor                Supplier details
  Invoice Number        Purchase invoice reference
  Warranty Start Date   Warranty start
  Warranty End Date     Warranty expiry
  AMC Details           Annual maintenance contract information
  Location              Current physical location
  Department            Responsible department
  Asset Condition       New, Good, Fair, Damaged
  Asset Status          Available, Assigned, Maintenance, Retired, Lost
  Remarks               Additional information

**Requirements:** - Create new assets. - Edit asset information. - View
complete asset details. - Upload purchase invoices and supporting
documents. - Upload asset images. - Search and filter assets. - Export
asset register. - Generate unique asset tags. - Prevent duplicate asset
tags and serial numbers where applicable.

### Module 5: Employee and Department Management

Maintain employee and organizational information.

**Employee Information:** - Employee ID. - Employee Name. - Email
Address. - Contact Number. - Department. - Designation. - Reporting
Manager. - Office Location. - Employment Status.

**Requirements:** - Create and manage employees. - Create and manage
departments. - Assign employees to departments. - Update employee
information. - Deactivate employees. - View assets currently assigned to
an employee. - View historical asset assignments.

### Module 6: Asset Allocation and Assignment

Allow asset managers to allocate IT assets to employees.

**Allocation Workflow:** 1. Select an available asset. 2. Select an
employee. 3. Enter allocation date. 4. Record asset condition. 5. Add
allocation remarks. 6. Generate an allocation record. 7. Obtain employee
acknowledgement. 8. Update asset status to Assigned.

**Requirements:** - Allocate assets to employees. - Record allocation
history. - Support employee acknowledgement. - Generate asset allocation
documents. - View currently assigned assets. - Prevent allocation of
unavailable assets. - Maintain assignment history.

### Module 7: Asset Return Management

Allow asset managers to process asset returns.

**Return Workflow:** 1. Select the employee. 2. Select the assigned
asset. 3. Record return date. 4. Inspect asset condition. 5. Add return
remarks. 6. Record missing accessories or damage. 7. Complete return. 8.
Update asset status accordingly.

**Requirements:** - Record asset returns. - Capture asset condition at
return. - Maintain return history. - Record damaged or missing
components. - Make returned assets available only after inspection and
approval.

### Module 8: Asset Transfer Management

Support transferring assets between employees, departments and
locations.

**Requirements:** - Transfer assets between employees. - Transfer assets
between departments. - Transfer assets between office locations. -
Record transfer date. - Record transfer reason. - Maintain transfer
history. - Capture acknowledgement from the receiving employee. -
Maintain previous ownership information.

### Module 9: Warranty and AMC Management

Track warranty and annual maintenance contract information.

**Requirements:** - Maintain warranty start and end dates. - Maintain
AMC start and end dates. - Record vendor information. - Record contract
reference numbers. - Identify warranties nearing expiry. - Identify
expired warranties. - Identify AMC renewals due. - Display upcoming
expiry notifications.

**Default Notification Rules:** - 90 days before expiry. - 60 days
before expiry. - 30 days before expiry. - On expiry.

These notification intervals should be configurable.

### Module 10: Asset Maintenance and Repair Management

Maintain maintenance and repair records for each asset.

**Requirements:** - Create maintenance requests. - Assign requests to IT
support personnel. - Record issue descriptions. - Record maintenance
priority. - Update maintenance status. - Record service provider
details. - Record repair costs. - Upload service reports and invoices. -
Record maintenance start and completion dates. - Maintain complete
maintenance history.

**Maintenance Status:** - Open. - Assigned. - In Progress. - Pending
Parts. - Completed. - Cancelled.

### Module 11: Asset Lifecycle Management

Track assets throughout their operational lifecycle.

**Lifecycle Stages:** 1. Procurement. 2. Registration. 3. Available. 4.
Allocation. 5. Active Usage. 6. Maintenance. 7. Return. 8. Reallocation.
9. Retirement / Disposal.

**Requirements:** - Track asset lifecycle stages. - Maintain lifecycle
history. - Record asset retirement. - Record retirement reason. - Record
disposal date. - Record disposal value. - Prevent retired assets from
being allocated. - Preserve historical records after retirement.

### Module 12: Asset Depreciation

Implement a basic asset depreciation calculation.

**Requirements:** - Record asset purchase cost. - Configure useful life
in years. - Configure residual value. - Calculate annual depreciation. -
Calculate accumulated depreciation. - Calculate current book value.

Implement the Straight-Line Depreciation Method.

**Formula:**

`Annual Depreciation = (Purchase Cost - Residual Value) / Useful Life`

The system should display the calculated depreciation and current book
value. Define how partial years and the depreciation start date are
handled.

### Module 13: Notifications and Alerts

Provide in-application notifications for important asset activities.

**Notification Events:** - Asset allocation. - Asset return. - Asset
transfer. - Maintenance request creation. - Maintenance completion. -
Warranty expiry. - AMC expiry. - Asset retirement.

**Requirements:** - Notification center. - Read and unread notification
status. - Notification history. - Role-based notification visibility.

Email notifications are optional and can be simulated for this
assignment.

### Module 14: Reports and Export

Provide management reports.

**Required Reports:** 1. Complete Asset Register. 2. Assets by Category.
3. Assets by Department. 4. Assets by Location. 5. Assigned Assets
Report. 6. Available Assets Report. 7. Asset Allocation History. 8.
Asset Return History. 9. Asset Transfer History. 10. Warranty Expiry
Report. 11. AMC Expiry Report. 12. Maintenance History Report. 13. Asset
Depreciation Report. 14. Retired Assets Report.

**Requirements:** - Date range filters. - Category filters. - Department
filters. - Location filters. - Status filters. - Export reports to CSV
and Excel. - Print-friendly report views.

## 5. Database Design Requirements

The application must use PostgreSQL with Prisma ORM.

The intern must design the database schema and prepare an ER diagram.

**Suggested Database Tables:**

  Table                Purpose
  -------------------- ----------------------------------
  users                Authentication and user accounts
  roles                Application roles
  user_roles           User-role mapping
  employees            Employee information
  departments          Department information
  locations            Office and asset locations
  asset_categories     Asset categories
  assets               Main asset register
  asset_documents      Asset attachments
  asset_assignments    Asset allocation records
  asset_returns        Asset return records
  asset_transfers      Asset transfer records
  asset_maintenance    Maintenance records
  asset_warranties     Warranty information
  asset_amc            AMC information
  asset_lifecycle      Lifecycle history
  asset_depreciation   Depreciation information
  notifications        Application notifications
  audit_logs           User activity history

**Database Requirements:** - Use primary and foreign key
relationships. - Use appropriate indexes. - Maintain `created_at` and
`updated_at` timestamps. - Use transactions for critical asset
operations. - Prevent duplicate asset records where applicable. - Use
appropriate constraints. - Implement soft deletion or deactivation where
historical records must be preserved.

The intern may introduce additional tables when justified by the
architecture.

## 6. UI/UX Requirements

The application must have a modern enterprise SaaS interface.

**Design Requirements:** - Responsive design. - Sidebar navigation. -
Dashboard layout. - Data tables with pagination. - Search and advanced
filters. - Reusable form components. - Modal dialogs. - Confirmation
dialogs. - Toast notifications. - Loading states. - Empty states. -
Error handling. - Consistent typography and spacing.

**Mandatory UI Components:** - Data tables. - Dropdowns. - Date
pickers. - Dialogs. - Cards. - Tabs. - Badges. - Forms. - Charts. -
Pagination. - Sidebar navigation.

Use shadcn/ui components wherever applicable.

## 7. Backend Development Requirements

The backend must be developed using NestJS.

**Expected Modules:** - Auth Module. - Users Module. - Employees
Module. - Departments Module. - Locations Module. - Asset Categories
Module. - Assets Module. - Asset Assignments Module. - Asset Returns
Module. - Asset Transfers Module. - Maintenance Module. - Warranty
Module. - Lifecycle Module. - Depreciation Module. - Notifications
Module. - Reports Module. - Audit Module.

**Backend Standards:** - Follow modular architecture. - Separate
controllers, services and DTOs. - Implement request validation. -
Implement exception handling. - Use authentication guards. - Implement
role-based authorization. - Use Prisma for database operations. -
Document REST APIs using Swagger. - Maintain consistent API response
structures.

## 8. Security and Non-Functional Requirements

-   Secure authentication and authorization.
-   Password hashing.
-   Input validation and sanitization.
-   Protection against unauthorized API access.
-   Role-based data access.
-   Secure file upload validation.
-   Restrict file types and sizes.
-   Maintain audit logs for important operations.
-   Use environment variables for configuration.
-   Avoid exposing sensitive information in API responses.
-   Handle database errors gracefully.
-   Maintain responsive application performance.
-   Ensure data integrity during asset allocation, transfer and return
    operations.

## 9. Development Timeline

**Duration: 4 Weeks**

  -----------------------------------------------------------------------
  Week                    Activities              Expected Deliverables
  ----------------------- ----------------------- -----------------------
  Week 1                  Requirement analysis,   Architecture diagram,
                          architecture, database  ER diagram,
                          design, project setup,  authentication and
                          authentication, master  master modules
                          data                    

  Week 2                  Asset registration,     Working asset register
                          asset management,       and assignment
                          employee management,    workflows
                          allocation and returns  

  Week 3                  Transfers, maintenance, Complete asset
                          warranty, lifecycle,    lifecycle functionality
                          depreciation and        
                          notifications           

  Week 4                  Dashboard, reports,     Production-style
                          testing, bug fixing,    application and final
                          documentation and       demonstration
                          deployment              
  -----------------------------------------------------------------------

## 10. Claude Code Usage Requirements

Claude Code must be used throughout the development lifecycle.

The intern must demonstrate AI-assisted development in the following
areas:

1.  Requirement analysis and clarification.
2.  Technical architecture planning.
3.  Database schema design.
4.  Next.js page development.
5.  NestJS API development.
6.  Prisma schema generation.
7.  UI component development.
8.  API integration.
9.  Debugging and troubleshooting.
10. Unit and integration test generation.
11. Code review and refactoring.
12. Technical documentation.

### Mandatory Claude Code Practices

-   Create and maintain a `CLAUDE.md` file.
-   Define project architecture and coding standards.
-   Use Claude Code to plan complex features before implementation.
-   Review generated code before accepting changes.
-   Ask Claude Code to identify security and performance issues.
-   Use Claude Code to generate test cases.
-   Maintain meaningful Git commits.
-   Document significant prompts and development decisions.

**Important:** The intern must understand and explain all implemented
functionality. Blindly accepting AI-generated code is not acceptable.

## 11. Testing Requirements

The intern must implement and execute tests for critical application
workflows.

**Mandatory Test Scenarios:** - User login and authorization. - Asset
registration. - Duplicate asset tag validation. - Asset allocation. -
Prevention of allocating an already assigned asset. - Asset return. -
Asset transfer. - Maintenance request creation. - Warranty expiry
calculation. - Depreciation calculation. - Asset retirement. - Report
filtering and export. - Audit log generation.

Include unit tests and API integration tests.

## 12. Final Deliverables

The intern must submit the following:

1.  Complete GitHub repository.
2.  Working deployed application.
3.  Next.js frontend source code.
4.  NestJS backend source code.
5.  PostgreSQL database schema.
6.  ER diagram.
7.  System architecture diagram.
8.  Swagger API documentation.
9.  README and setup instructions.
10. Environment variable template (`.env.example`).
11. Database migration scripts.
12. Test cases and test execution report.
13. Technical documentation.
14. Claude Code usage documentation.
15. Final project demonstration.

## 13. Evaluation Criteria

  Evaluation Area                                Weight
  ------------------------------------------ ----------
  Effective Claude Code Usage                       15%
  Next.js Frontend Development                      15%
  NestJS Backend Development                        15%
  PostgreSQL and Database Design                    15%
  Business Logic and Asset Workflows                15%
  Code Quality and Security                         10%
  Testing and Documentation                          5%
  Technical Understanding and Presentation          10%
  **Total**                                    **100%**

## 14. Project Acceptance Criteria

The project will be considered complete only when:

-   Users can log in based on their assigned roles.
-   Administrators can manage users and master data.
-   Asset managers can register and maintain IT assets.
-   Assets can be allocated, returned and transferred.
-   Complete asset history is maintained.
-   Maintenance and warranty records are functional.
-   Asset depreciation is calculated correctly.
-   Dashboards display accurate information.
-   Reports can be filtered and exported.
-   Critical operations are covered by tests.
-   The application is deployed and accessible.
-   The intern can explain the complete application architecture and
    demonstrate the major workflows.

## 15. Additional Challenges (Optional)

These features can be introduced after successful completion of the
mandatory scope.

-   QR code generation for every asset.
-   Barcode scanning for asset identification.
-   Bulk asset import using Excel.
-   Bulk asset allocation.
-   Asset verification and physical audit.
-   Asset acknowledgement using digital signatures.
-   Asset movement tracking.
-   Multi-organization support.
-   Configurable approval workflows.
-   Advanced inventory analytics.

## 16. Final Expectations

The goal of this assignment is not simply to build an asset register
with CRUD operations.

The intern is expected to demonstrate the ability to:

-   Understand business requirements.
-   Design a scalable full-stack architecture.
-   Build reusable frontend components.
-   Develop modular backend services.
-   Design relational databases.
-   Implement real-world business workflows.
-   Use Claude Code effectively throughout development.
-   Debug, test and improve AI-generated code.
-   Deliver a complete, maintainable software application.

**The application must be developed from an empty GitHub repository
using the prescribed technology stack and AI-assisted development
practices.**

**Scope control:** Complete the mandatory requirements first. Do not
start optional features until the core asset registration, allocation,
return, transfer and maintenance workflows are fully functional.
