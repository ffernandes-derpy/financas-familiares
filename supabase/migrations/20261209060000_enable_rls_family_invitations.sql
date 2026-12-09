-- Defense in depth: keep invitation records accessible only through controlled SECURITY DEFINER RPCs.
ALTER TABLE private.family_invitations ENABLE ROW LEVEL SECURITY;
