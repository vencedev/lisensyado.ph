# Admin-Managed Staff Roles

Only Admin and Reviewee are built-in Account Roles; staff duties such as Instructor, Moderator, and Finance are custom Staff Roles whose capabilities and assignments are controlled by Admin. This keeps staff access explicit, least-privilege, and under the platform Admin's authority.

Each Staff Role's portal can present all Programs or an Admin-selected subset.
This is interface configuration; API access continues to be authorized by the
User's assigned Capabilities.

## Considered Options

- Keep Instructor as a built-in Account Role and let delegated Role Managers manage Staff Roles. Rejected because staff duties must be Admin-controlled capabilities, not a third built-in privilege category.
