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
- Booking validity is enforced in Postgres (`book_appointment`/`reschedule_appointment`/`set_appointment_status` + exclusion constraint); `src/lib/availability.ts` mirrors `check_slot` for slot listing only — keep both in sync.
- Roles live in `user_roles` (never on profiles); first signup becomes admin via trigger, later accounts only via admin server functions.
- WhatsApp goes through the Lovable connector gateway; inbound webhooks are stored in `whatsapp_webhook_events` before processing. Test mode never contacts Meta.
- tsconfig strict extras (exactOptionalPropertyTypes, noUncheckedIndexedAccess, noPropertyAccessFromIndexSignature, noImplicitReturns) are disabled to keep Supabase JSON handling readable.
