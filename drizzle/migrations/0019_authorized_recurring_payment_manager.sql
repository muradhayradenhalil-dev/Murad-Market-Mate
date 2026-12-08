CREATE TABLE public.recurring_rules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT public.shop_owner_id(),
 name text NOT NULL, kind text NOT NULL DEFAULT 'expense' CHECK(kind IN ('expense','equb')),
 category text NOT NULL DEFAULT 'rent', amount numeric NOT NULL CHECK(amount > 0),
 fixed_expense_id uuid UNIQUE REFERENCES public.fixed_expenses(id) ON DELETE CASCADE,
 equb_group_id uuid UNIQUE REFERENCES public.equb_groups(id) ON DELETE CASCADE,
 frequency text NOT NULL DEFAULT 'daily' CHECK(frequency IN ('daily','weekly','monthly','yearly')),
 every_n integer NOT NULL DEFAULT 1 CHECK(every_n BETWEEN 1 AND 365),
 start_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Africa/Addis_Ababa')::date, end_on date,
 next_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Africa/Addis_Ababa')::date, occurrence integer NOT NULL DEFAULT 0,
 sources jsonb NOT NULL DEFAULT '[{"account_id":null,"method":"cash"}]',
 enabled boolean NOT NULL DEFAULT true, authorized boolean NOT NULL DEFAULT false, authorized_by uuid, authorized_at timestamptz,
 last_status text NOT NULL DEFAULT 'pending' CHECK(last_status IN ('pending','recorded','blocked','failed','finished')),
 created_at timestamptz NOT NULL DEFAULT now(), CHECK(end_on IS NULL OR end_on >= start_on),
 CHECK((kind = 'equb' AND equb_group_id IS NOT NULL) OR (kind = 'expense' AND equb_group_id IS NULL))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_rules TO authenticated;
GRANT ALL ON public.recurring_rules TO service_role;
ALTER TABLE public.recurring_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "money users read rules" ON public.recurring_rules FOR SELECT TO authenticated USING(user_id = public.shop_owner_id() AND public.shop_can('money'));
CREATE POLICY "owner inserts rules" ON public.recurring_rules FOR INSERT TO authenticated WITH CHECK(user_id = auth.uid() AND public.shop_role() = 'owner');
CREATE POLICY "owner changes rules" ON public.recurring_rules FOR UPDATE TO authenticated USING(user_id = auth.uid() AND public.shop_role() = 'owner') WITH CHECK(user_id = auth.uid() AND public.shop_role() = 'owner');
CREATE POLICY "owner deletes rules" ON public.recurring_rules FOR DELETE TO authenticated USING(user_id = auth.uid() AND public.shop_role() = 'owner');
CREATE TABLE public.recurring_payment_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, rule_id uuid REFERENCES public.recurring_rules(id) ON DELETE SET NULL,
 rule_name text NOT NULL, due_on date NOT NULL, amount numeric NOT NULL, status text NOT NULL CHECK(status IN ('recorded','blocked','failed','finished')),
 account_id uuid REFERENCES public.money_accounts(id) ON DELETE SET NULL, method text, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.recurring_payment_events TO authenticated;
GRANT ALL ON public.recurring_payment_events TO service_role;
ALTER TABLE public.recurring_payment_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "money users read payment history" ON public.recurring_payment_events FOR SELECT TO authenticated USING(user_id = public.shop_owner_id() AND public.shop_can('money'));
CREATE UNIQUE INDEX recurring_recorded_once ON public.recurring_payment_events(rule_id,due_on) WHERE status = 'recorded';
CREATE INDEX recurring_due_idx ON public.recurring_rules(next_on) WHERE authorized AND enabled;

CREATE FUNCTION public.recurring_date(p_start date, p_frequency text, p_every integer, p_occurrence integer) RETURNS date LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT CASE p_frequency WHEN 'daily' THEN p_start + p_every * p_occurrence WHEN 'weekly' THEN p_start + 7 * p_every * p_occurrence WHEN 'monthly' THEN (p_start + make_interval(months => p_every * p_occurrence))::date ELSE (p_start + make_interval(years => p_every * p_occurrence))::date END
$$;
CREATE FUNCTION public.validate_recurring_rule() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s jsonb; changed boolean := false;
BEGIN
 IF jsonb_typeof(NEW.sources) <> 'array' OR jsonb_array_length(NEW.sources) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Choose funding sources'; END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(NEW.sources) LOOP
  IF s->>'account_id' IS NULL THEN
   IF s->>'method' IS DISTINCT FROM 'cash' THEN RAISE EXCEPTION 'Unlinked source must be cash'; END IF;
  ELSIF NOT EXISTS(SELECT 1 FROM money_accounts WHERE id = (s->>'account_id')::uuid AND user_id = NEW.user_id) THEN RAISE EXCEPTION 'Invalid funding account'; END IF;
 END LOOP;
 IF NEW.fixed_expense_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM fixed_expenses WHERE id = NEW.fixed_expense_id AND user_id = NEW.user_id) THEN RAISE EXCEPTION 'Invalid fixed expense'; END IF;
 IF NEW.equb_group_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM equb_groups WHERE id = NEW.equb_group_id AND user_id = NEW.user_id) THEN RAISE EXCEPTION 'Invalid Equb group'; END IF;
 IF TG_OP = 'INSERT' THEN NEW.authorized := false; NEW.next_on := NEW.start_on; NEW.occurrence := 0;
 ELSE
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'Owner cannot change'; END IF;
  changed := ROW(NEW.name,NEW.kind,NEW.category,NEW.amount,NEW.fixed_expense_id,NEW.equb_group_id,NEW.frequency,NEW.every_n,NEW.start_on,NEW.end_on,NEW.sources) IS DISTINCT FROM ROW(OLD.name,OLD.kind,OLD.category,OLD.amount,OLD.fixed_expense_id,OLD.equb_group_id,OLD.frequency,OLD.every_n,OLD.start_on,OLD.end_on,OLD.sources);
  IF changed THEN NEW.authorized := false; NEW.last_status := 'pending'; END IF;
  IF ROW(NEW.start_on,NEW.frequency,NEW.every_n) IS DISTINCT FROM ROW(OLD.start_on,OLD.frequency,OLD.every_n) THEN NEW.occurrence := 0; NEW.next_on := NEW.start_on; END IF;
  IF NEW.authorized AND NOT OLD.authorized THEN
   IF auth.uid() IS DISTINCT FROM NEW.user_id OR public.shop_role() <> 'owner' THEN RAISE EXCEPTION 'Only owner can authorize'; END IF;
   NEW.authorized_by := auth.uid(); NEW.authorized_at := now();
  END IF;
 END IF;
 IF NOT NEW.authorized THEN NEW.authorized_by := NULL; NEW.authorized_at := NULL; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER recurring_rule_validation BEFORE INSERT OR UPDATE ON public.recurring_rules FOR EACH ROW EXECUTE FUNCTION public.validate_recurring_rule();

INSERT INTO public.recurring_rules(user_id,name,category,amount,fixed_expense_id,frequency,start_on,sources)
SELECT user_id,name,category,amount,id,frequency,
 CASE WHEN last_recorded_on IS NULL THEN (now() AT TIME ZONE 'Africa/Addis_Ababa')::date WHEN frequency='daily' THEN last_recorded_on+1 WHEN frequency='weekly' THEN last_recorded_on+7 ELSE (last_recorded_on+interval '1 month')::date END,
 jsonb_build_array(jsonb_build_object('account_id',account_id,'method',method)) FROM public.fixed_expenses;
INSERT INTO public.recurring_rules(user_id,name,kind,amount,equb_group_id,frequency,start_on,sources)
SELECT g.user_id,g.name,'equb',g.contribution,g.id,g.frequency,
 COALESCE((SELECT CASE WHEN g.frequency='daily' THEN max(entry_date)+1 WHEN g.frequency='weekly' THEN max(entry_date)+7 ELSE (max(entry_date)+interval '1 month')::date END FROM equb_entries WHERE group_id=g.id AND kind='contribution'),g.start_date),
 '[{"account_id":null,"method":"cash"}]'::jsonb FROM public.equb_groups g;
CREATE FUNCTION public.draft_recurring_template() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF TG_TABLE_NAME = 'fixed_expenses' THEN
  INSERT INTO recurring_rules(user_id,name,category,amount,fixed_expense_id,frequency,start_on,sources) VALUES(NEW.user_id,NEW.name,NEW.category,NEW.amount,NEW.id,NEW.frequency,COALESCE(NEW.last_recorded_on+1,(now() AT TIME ZONE 'Africa/Addis_Ababa')::date),jsonb_build_array(jsonb_build_object('account_id',NEW.account_id,'method',NEW.method)));
 ELSE
  INSERT INTO recurring_rules(user_id,name,kind,amount,equb_group_id,frequency,start_on) VALUES(NEW.user_id,NEW.name,'equb',NEW.contribution,NEW.id,NEW.frequency,NEW.start_date);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fixed_expense_draft_rule AFTER INSERT ON public.fixed_expenses FOR EACH ROW EXECUTE FUNCTION public.draft_recurring_template();
CREATE TRIGGER equb_draft_rule AFTER INSERT ON public.equb_groups FOR EACH ROW EXECUTE FUNCTION public.draft_recurring_template();

CREATE FUNCTION public.process_recurring_payments(p_today date, p_kind text DEFAULT NULL, p_owner uuid DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; s jsonb; acc uuid; chosen uuid; method_name text; balance numeric; funded boolean; status_name text; n int := 0; cnt int; max_count int; step int; next_date date;
BEGIN
 PERFORM pg_advisory_xact_lock(610812);
 FOR r IN SELECT * FROM recurring_rules WHERE enabled AND authorized AND next_on <= p_today AND (p_kind IS NULL OR kind=p_kind) AND (p_owner IS NULL OR user_id=p_owner) ORDER BY user_id,next_on,id FOR UPDATE LOOP
  step := 0;
  WHILE r.next_on <= p_today AND step < 366 LOOP
   step := step + 1;
   IF r.end_on IS NOT NULL AND r.next_on > r.end_on THEN UPDATE recurring_rules SET last_status='finished',enabled=false WHERE id=r.id; EXIT; END IF;
   IF r.kind='equb' THEN
    SELECT members INTO max_count FROM equb_groups WHERE id=r.equb_group_id FOR UPDATE;
    SELECT count(*) INTO cnt FROM equb_entries WHERE group_id=r.equb_group_id AND kind='contribution';
    IF cnt >= max_count THEN UPDATE recurring_rules SET last_status='finished',enabled=false WHERE id=r.id; EXIT; END IF;
   END IF;
   BEGIN
    status_name := 'recorded'; funded := false; chosen := NULL; method_name := NULL;
    IF EXISTS(SELECT 1 FROM recurring_payment_events WHERE rule_id=r.id AND due_on=r.next_on AND status='recorded') OR
       (r.fixed_expense_id IS NOT NULL AND EXISTS(SELECT 1 FROM expenses WHERE fixed_expense_id=r.fixed_expense_id AND expense_date=r.next_on)) OR
       (r.kind='equb' AND EXISTS(SELECT 1 FROM equb_entries WHERE group_id=r.equb_group_id AND kind='contribution' AND entry_date=r.next_on)) THEN
      funded := true;
    ELSE
     PERFORM id FROM money_accounts WHERE user_id=r.user_id AND id IN (SELECT (value->>'account_id')::uuid FROM jsonb_array_elements(r.sources) WHERE value->>'account_id' IS NOT NULL) ORDER BY id FOR UPDATE;
     FOR s IN SELECT value FROM jsonb_array_elements(r.sources) LOOP
      acc := (s->>'account_id')::uuid;
      IF acc IS NULL THEN chosen := NULL; method_name := 'cash'; funded := true; EXIT; END IF;
      SELECT a.opening_balance + COALESCE((SELECT sum(CASE WHEN t.direction='in' THEN t.amount ELSE -t.amount END) FROM account_transactions t WHERE t.account_id=a.id),0), CASE WHEN a.kind='telebirr' THEN 'telebirr' WHEN a.kind='cash' THEN 'cash' ELSE 'bank' END INTO balance, method_name FROM money_accounts a WHERE a.id=acc AND a.user_id=r.user_id;
      IF FOUND AND balance >= r.amount THEN chosen := acc; funded := true; EXIT; END IF;
     END LOOP;
     IF NOT funded THEN status_name := 'blocked';
     ELSE
      IF r.kind='expense' THEN
       INSERT INTO expenses(user_id,expense_date,category,description,amount,method,account_id,fixed_expense_id) VALUES(r.user_id,r.next_on,r.category,r.name,r.amount,method_name,chosen,r.fixed_expense_id);
       IF r.fixed_expense_id IS NOT NULL THEN UPDATE fixed_expenses SET last_recorded_on=GREATEST(COALESCE(last_recorded_on,r.next_on),r.next_on) WHERE id=r.fixed_expense_id; END IF;
      ELSE
       INSERT INTO equb_entries(user_id,group_id,kind,amount,entry_date,note,account_id) VALUES(r.user_id,r.equb_group_id,'contribution',r.amount,r.next_on,r.name,chosen);
      END IF;
      INSERT INTO recurring_payment_events(user_id,rule_id,rule_name,due_on,amount,status,account_id,method) VALUES(r.user_id,r.id,r.name,r.next_on,r.amount,'recorded',chosen,method_name);
      n := n+1;
     END IF;
    END IF;
    IF NOT funded THEN
     UPDATE recurring_rules SET last_status='blocked' WHERE id=r.id;
     IF NOT EXISTS(SELECT 1 FROM recurring_payment_events WHERE rule_id=r.id AND due_on=r.next_on AND status='blocked') THEN INSERT INTO recurring_payment_events(user_id,rule_id,rule_name,due_on,amount,status) VALUES(r.user_id,r.id,r.name,r.next_on,r.amount,'blocked'); END IF;
     EXIT;
    END IF;
    r.occurrence := r.occurrence+1; next_date := public.recurring_date(r.start_on,r.frequency,r.every_n,r.occurrence); r.next_on := next_date;
    UPDATE recurring_rules SET occurrence=r.occurrence,next_on=next_date,last_status='recorded' WHERE id=r.id;
   EXCEPTION WHEN OTHERS THEN
    UPDATE recurring_rules SET last_status='failed' WHERE id=r.id;
    IF NOT EXISTS(SELECT 1 FROM recurring_payment_events WHERE rule_id=r.id AND due_on=r.next_on AND status='failed') THEN INSERT INTO recurring_payment_events(user_id,rule_id,rule_name,due_on,amount,status) VALUES(r.user_id,r.id,r.name,r.next_on,r.amount,'failed'); END IF;
    EXIT;
   END;
  END LOOP;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.process_recurring_payments(date,text,uuid),public.validate_recurring_rule(),public.draft_recurring_template() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.auto_record_fixed_expenses(p_today date DEFAULT (now() AT TIME ZONE 'Africa/Addis_Ababa')::date) RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT public.process_recurring_payments(p_today,'expense',NULL) $$;
CREATE OR REPLACE FUNCTION public.auto_record_equb(p_today date DEFAULT (now() AT TIME ZONE 'Africa/Addis_Ababa')::date) RETURNS TABLE(owner uuid,n integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o uuid; c int;
BEGIN FOR o IN SELECT DISTINCT user_id FROM recurring_rules WHERE kind='equb' LOOP c := public.process_recurring_payments(p_today,'equb',o); RETURN QUERY SELECT o,c; END LOOP; END $$;
CREATE OR REPLACE FUNCTION public.run_daily_automation(p_today date DEFAULT (now() AT TIME ZONE 'Africa/Addis_Ababa')::date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o uuid; e int; q int;
BEGIN FOR o IN SELECT DISTINCT user_id FROM recurring_rules LOOP e := public.process_recurring_payments(p_today,'expense',o); q := public.process_recurring_payments(p_today,'equb',o); INSERT INTO automation_runs(user_id,run_on,expenses_recorded,equb_recorded) VALUES(o,p_today,e,q); END LOOP; END $$;
CREATE FUNCTION public.run_my_recurring_payments() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN IF auth.uid() IS NULL OR public.shop_role()<>'owner' THEN RAISE EXCEPTION 'Owner only'; END IF; RETURN public.process_recurring_payments((now() AT TIME ZONE 'Africa/Addis_Ababa')::date,NULL,auth.uid()); END $$;
REVOKE ALL ON FUNCTION public.run_my_recurring_payments() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.run_my_recurring_payments() TO authenticated;
COMMENT ON COLUMN public.fixed_expenses.frequency IS 'Template frequency; automated scheduling and authorization are controlled by recurring_rules.';
COMMENT ON COLUMN public.equb_groups.frequency IS 'Group frequency; automated scheduling and authorization are controlled by recurring_rules.';