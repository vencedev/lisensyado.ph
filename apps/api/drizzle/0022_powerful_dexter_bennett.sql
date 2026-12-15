ALTER TABLE "staff_roles" DROP CONSTRAINT "staff_roles_name_check";--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_name_check" CHECK (length(trim("staff_roles"."name")) BETWEEN 2 AND 50 AND lower(trim("staff_roles"."name")) NOT IN ('admin', 'reviewee'));--> statement-breakpoint
DO $$
DECLARE
  admin_user_id uuid;
  instructor_role_id uuid;
  instructor_user record;
BEGIN
  SELECT id INTO admin_user_id
  FROM users
  WHERE role = 'admin'
  ORDER BY created_at, id
  LIMIT 1;

  IF (
    EXISTS (SELECT 1 FROM users WHERE role = 'instructor')
    OR EXISTS (
      SELECT 1
      FROM staff_role_capabilities
      WHERE capability_key = 'staff_roles.manage'
    )
  ) AND admin_user_id IS NULL THEN
    RAISE EXCEPTION 'Cannot migrate staff access without an Admin user';
  END IF;

  IF EXISTS (SELECT 1 FROM users WHERE role = 'instructor') THEN
    INSERT INTO staff_roles (
      name,
      description,
      status,
      created_by_user_id,
      updated_by_user_id,
      activated_at
    )
    VALUES (
      'Instructor',
      'Migrated from the built-in Instructor account role.',
      'active',
      admin_user_id,
      admin_user_id,
      now()
    )
    RETURNING id INTO instructor_role_id;

    INSERT INTO staff_role_capabilities (
      staff_role_id,
      capability_key,
      granted_by_user_id
    )
    VALUES (instructor_role_id, 'content.manage', admin_user_id);

    INSERT INTO staff_role_layouts (staff_role_id, updated_by_user_id)
    VALUES (instructor_role_id, admin_user_id);

    INSERT INTO staff_role_audit (
      actor_user_id,
      staff_role_id,
      action,
      before_json,
      after_json
    )
    VALUES (
      admin_user_id,
      instructor_role_id,
      'role.migrated',
      NULL,
      jsonb_build_object(
        'name', 'Instructor',
        'status', 'active',
        'capabilities', jsonb_build_array('content.manage')
      )
    );

    FOR instructor_user IN
      SELECT id FROM users WHERE role = 'instructor'
    LOOP
      INSERT INTO user_staff_roles (
        user_id,
        staff_role_id,
        assigned_by_user_id
      )
      VALUES (
        instructor_user.id,
        instructor_role_id,
        admin_user_id
      );

      INSERT INTO staff_role_audit (
        actor_user_id,
        staff_role_id,
        target_user_id,
        action,
        before_json,
        after_json
      )
      VALUES (
        admin_user_id,
        instructor_role_id,
        instructor_user.id,
        'user.staff_roles_migrated',
        jsonb_build_object('accountRole', 'instructor'),
        jsonb_build_object(
          'accountRole', 'reviewee',
          'staffRole', 'Instructor',
          'capabilities', jsonb_build_array('content.manage')
        )
      );
    END LOOP;

    UPDATE users
    SET role = 'reviewee'
    WHERE role = 'instructor';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM staff_role_capabilities
    WHERE capability_key = 'staff_roles.manage'
  ) THEN
    INSERT INTO staff_role_audit (
      actor_user_id,
      staff_role_id,
      action,
      before_json,
      after_json
    )
    SELECT
      admin_user_id,
      staff_role_id,
      'role.capabilities_migrated',
      jsonb_build_object(
        'capabilities',
        jsonb_agg(capability_key ORDER BY capability_key)
      ),
      jsonb_build_object(
        'capabilities',
        to_jsonb(
          array_remove(
            array_agg(capability_key ORDER BY capability_key),
            'staff_roles.manage'
          )
        ),
        'reason', 'Staff Role management is Admin-only'
      )
    FROM staff_role_capabilities
    GROUP BY staff_role_id
    HAVING bool_or(capability_key = 'staff_roles.manage');

    DELETE FROM staff_role_capabilities
    WHERE capability_key = 'staff_roles.manage';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_check" CHECK ("users"."role" IN ('admin', 'reviewee'));