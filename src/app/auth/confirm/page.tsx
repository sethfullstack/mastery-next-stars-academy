
import { acceptInvite } from "./actions";

type ConfirmInvitePageProps = {
  searchParams: Promise<{
    token_hash?: string;
    type?: string;
  }>;
};

export default async function ConfirmInvitePage({
  searchParams,
}: ConfirmInvitePageProps) {
  const params = await searchParams;

  const tokenHash = params.token_hash ?? "";
  const inviteType = params.type ?? "";

  const valid =
    tokenHash.length > 0 &&
    tokenHash.length <= 2048 &&
    inviteType === "invite";

  return (
    <main className="center-page">
      <section className="surface-card narrow-card">
        <p className="eyebrow">
          NEXT STARS ACADEMY · MASTERY
        </p>

        {valid ? (
          <>
            <h1>Welcome to MASTERY</h1>

            <p className="muted">
              Your academy has invited you to join
              MASTERY. Accept your invitation to
              create your account password.
            </p>

            <form action={acceptInvite} className="form-stack">
              <input
                type="hidden"
                name="token_hash"
                value={tokenHash}
              />

              <button
                type="submit"
                className="button button-primary button-full"
              >
                Accept invitation
              </button>
            </form>

            <p className="muted">
              Your invitation will only be verified
              when you press the button.
            </p>
          </>
        ) : (
          <>
            <h1>Invitation unavailable</h1>

            <p className="muted">
              This invitation link is invalid or
              incomplete. Please contact Next Stars
              Academy for a new invitation.
            </p>

            <a
              href="/login"
              className="button button-secondary button-full"
            >
              Return to login
            </a>
          </>
        )}
      </section>
    </main>
  );
}
