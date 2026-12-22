-- Deleting a thread removes its journal rows (ADR-0008 otherwise forbids it). A DELETE passes only inside a
-- transaction that set `jarvis.purge_journals` to 'on' (PgThreadRepository.deleteWithContents); UPDATE never does.
CREATE OR REPLACE FUNCTION "forbid_journal_mutation"() RETURNS trigger AS $$
BEGIN
	IF TG_OP = 'DELETE' AND current_setting('jarvis.purge_journals', true) = 'on' THEN
		RETURN OLD;
	END IF;
	RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
		USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;
