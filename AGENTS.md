<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules
- Agent integrations use OAuth-verified caller-scoped clients and existing active-staff RPC checks plus RLS; MCP tools are read-only, and browser tools register only in their owning screen to preserve least privilege.
- Portfolio metadata is scoped by professional ownership in RLS; photos use private storage with expiring signed links, and only active online professionals expose portfolio metadata publicly.
- Avatar/cover uploads live in the private `professional-media` bucket with metadata in `professional_media` (one row per professional+kind); the public stable URL is `/api/public/media/<id>` served by a server route that only streams files of active, online-booking professionals. `professionals.photo_url`/`cover_url` accept `https://` or `/api/public/media/` (CHECK constraints).
- Booking validity is enforced in Postgres (`book_appointment`/`reschedule_appointment`/`set_appointment_status` + exclusion constraint); `src/lib/availability.ts` mirrors `check_slot` for slot listing only — keep both in sync.
- Roles live in `user_roles`; a durable singleton claim and serialized Auth trigger close initial setup permanently. Subsequent accounts consume a short-lived, email-bound, active-admin-issued ticket in `staff_provisioning_requests`, because Auth may apply app_metadata only after its INSERT trigger runs; user metadata alone never grants access.
- Active access is enforced by database role helpers; staff edits use the authenticated `manage_staff_access` transaction, and Auth creation compensates only its newly created account on failure to avoid partial roles, links or audit records.
- Professionals cannot read customer rows directly; scoped contact RPCs return only names and masked phones for their own appointments to protect sensitive customer fields at the data boundary.
- WhatsApp uses the Lovable gateway for Meta or an explicitly selected dedicated Connect bridge; keep the Baileys service loopback-only, with token-authenticated outbound bridge calls and durable Cloud inbox/outbox. Dedicated Node scripts under scripts/connect-whatsapp must never enter the web runtime; unknown sends and interrupted bot work require review instead of blind replay. Test mode never sends to either provider.
- tsconfig strict extras (exactOptionalPropertyTypes, noUncheckedIndexedAccess, noPropertyAccessFromIndexSignature, noImplicitReturns) are disabled to keep Supabase JSON handling readable.
- Appointments are written only via book/reschedule/set_status RPCs (table writes revoked); a trigger derives end_at/occupied and every agenda writer takes `lock_professional_agenda`, so the exclusion constraint cannot be bypassed. Concurrency test: `bun ./scripts/booking-concurrency.ts` (then delete ZZTEST-* rows).
- Customer self-booking goes through anon-granted security-definer RPCs (public_professional_page/list, public_available_slots, public_book) keyed by professionals.slug; they expose no customer data and create pending 'online' appointments under the shared agenda lock.
