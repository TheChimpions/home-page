import FadeUp from "@/components/ui/FadeUp";
import {
  SNAPSHOT_MIRROR_ORIGIN,
  SNAPSHOT_MIRROR_URL,
} from "@/lib/snapshot-mirror";
import CommandBlock from "./CommandBlock";
import SnapshotStatus from "./SnapshotStatus";

const ARISE_REPO = "https://github.com/TheChimpions/arise";
const PERCH_REPO = "https://github.com/TheChimpions/perch-watchtower";

const aquaGradient = {
  background:
    "linear-gradient(90deg, #11EEB4 0%, #b9feeb 25%, #11EEB4 50%, #b9feeb 75%, #11EEB4 100%)",
  backgroundSize: "200% 100%",
  backgroundClip: "text",
  WebkitBackgroundClip: "text",
  color: "transparent",
  WebkitTextFillColor: "transparent",
} as React.CSSProperties;

const linkClass =
  "text-gray-modern-50 hover:text-gold-500 font-sans text-lg transition-colors underline underline-offset-2 decoration-gray-modern-400 hover:decoration-gold-500";

const ariseCommands = [
  `git clone ${ARISE_REPO} && cd arise`,
  "",
  "# a new server: asks which client to set up, then sets it up",
  "./system.sh --host <ip> --ssh-key ~/.ssh/<key>",
  "",
  "# a server that already runs a validator: a newer release of what it runs",
  "./system.sh upgrade --host <ip> --ssh-key ~/.ssh/<key>",
];

const snapshotCommands = [
  "# the current mainnet full snapshot, in 16 pieces at once",
  `aria2c -x 16 -s 16 "$(curl -s -o /dev/null -w '%{redirect_url}' ${SNAPSHOT_MIRROR_URL}/snapshot.tar.bz2)"`,
  "",
  "# its name, slot, size and sha256",
  `curl -s ${SNAPSHOT_MIRROR_URL}/latest.json`,
];

const perchCommands = [
  `curl -fsSLO ${PERCH_REPO}/releases/latest/download/install.sh`,
  "less install.sh          # it runs as root; read it first",
  "sudo bash install.sh",
];

interface ToolLink {
  label: string;
  href: string;
}

interface ToolProps {
  step: string;
  name: string;
  tagline: string;
  color: string;
  description: React.ReactNode;
  features: string[];
  links: ToolLink[];
  children: React.ReactNode;
}

function Tool({
  step,
  name,
  tagline,
  color,
  description,
  features,
  links,
  children,
}: ToolProps) {
  return (
    <article className="grid grid-cols-1 gap-8 rounded-sm border border-gray-modern-800 bg-gray-modern-950 p-6 shadow-[0_0_18px_rgba(0,0,0,0.25)] lg:grid-cols-2 lg:gap-12 lg:p-10">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <p
            className="font-sans text-lg leading-5 uppercase"
            style={{ color }}
          >
            {step}
          </p>
          <h2 className="text-white font-title text-[2.5rem] leading-10">
            {name}
          </h2>
          <p className="text-gray-modern-100 font-sans text-xl font-bold leading-6">
            {tagline}
          </p>
        </div>

        <p className="text-gray-modern-300 font-sans text-xl leading-6">
          {description}
        </p>

        <ul className="flex flex-col gap-3">
          {features.map((feature) => (
            <li
              key={feature}
              className="flex items-start gap-3 text-gray-modern-200 font-sans text-lg leading-5"
            >
              <span
                aria-hidden="true"
                className="mt-1 size-2.5 shrink-0 [image-rendering:pixelated]"
                style={{ backgroundColor: color }}
              />
              {feature}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              {link.label} →
            </a>
          ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </article>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-gray-modern-400 font-sans text-lg leading-5">
      {children}
    </p>
  );
}

export default function ValidatorToolkit() {
  return (
    <section id="toolkit" className="flex flex-col gap-10">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 text-center">
        <h1 className="text-white font-title leading-11 text-[40px] xs:text-[50px] sm:leading-12">
          The Validator{" "}
          <span className="animate-gradient-flow" style={aquaGradient}>
            Toolkit
          </span>
        </h1>
        <p className="text-gray-modern-400 font-sans text-xl leading-6">
          Running a validator of your own? These are the tools we run ours
          with: set a server up, get it a snapshot, and get paged when it is in
          trouble. Free for any operator to use.
        </p>
      </div>

      <aside
        aria-label="Disclaimer"
        className="mx-auto w-full max-w-3xl rounded-sm border border-gold-500/40 bg-gold-500/5 px-5 py-4 text-center"
      >
        <p className="text-gray-modern-200 font-sans text-lg leading-6">
          <span className="font-bold text-gold-500">Use at your own risk.</span>{" "}
          These tools are provided as is, with no warranty. The Chimpions
          accept no responsibility for mistakes in them, for their misuse, or
          for any loss that follows, including downtime, lost stake or lost
          rewards. Read the code and verify everything before you trust it
          with a validator.
        </p>
      </aside>

      <FadeUp>
        <Tool
          step="Set up"
          name="Arise"
          tagline="From a bare Ubuntu server to a running validator."
          color="#eeb411"
          description="Scripts that set a Solana validator up over SSH and keep it moving afterwards: upgrades, a change of client, a move onto Firedancer, and a hand-over of the staked identity between two hosts."
          features={[
            "Jito, Agave, Firedancer, FireBAM and the Yuca clients",
            "Disks, kernel tuning, firewall and SSH hardening in one run",
            "Moves the staked identity between hosts without a restart",
            "Bash you can read: no binary, no daemon, nothing reported to anyone",
          ]}
          links={[
            { label: "Arise on GitHub", href: ARISE_REPO },
            {
              label: "Security model",
              href: `${ARISE_REPO}/blob/main/docs/security-model.md`,
            },
          ]}
        >
          <CommandBlock lines={ariseCommands} copyLabel="Copy Arise commands" />
          <Note>
            Experimental software that formats disks, hardens SSH and restarts
            validators. Read{" "}
            <a
              href={`${ARISE_REPO}#before-you-run-it`}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              Before you run it
            </a>{" "}
            first, and try testnet before mainnet.
          </Note>
        </Tool>
      </FadeUp>

      <FadeUp>
        <Tool
          step="Sync"
          name="Chimp Snap"
          tagline="Mainnet snapshots, downloaded in parallel."
          color="#11EEB4"
          description="A validator's RPC port serves a snapshot as a single stream, which is why a full one from a peer takes an hour or more. Our mirror keeps the latest mainnet full snapshot on Cloudflare and serves it with byte ranges, so it comes in as many pieces at once as you ask for."
          features={[
            "The latest mainnet-beta full snapshot, refreshed every 6 to 12 hours",
            "Byte ranges honored: aria2c or any parallel downloader works",
            "A SHA-256 for every snapshot, to show the download arrived whole",
            "Open to anyone: no account, no key",
          ]}
          links={[
            { label: "Mirror status", href: SNAPSHOT_MIRROR_ORIGIN },
            {
              label: "latest.json",
              href: `${SNAPSHOT_MIRROR_URL}/latest.json`,
            },
          ]}
        >
          <SnapshotStatus />
          <CommandBlock
            lines={snapshotCommands}
            copyLabel="Copy snapshot download commands"
          />
          <Note>
            Do not take a snapshot on the mirror&apos;s word. Start your
            validator with <code className="whitespace-nowrap font-mono text-sm text-gray-modern-200">
              --known-validator
            </code> (Agave) or a gossip
            allow list (Firedancer), and it accepts the snapshot only when
            validators you named vouch for that slot and hash. Arise fetches
            from this mirror by default when it stages Firedancer.
          </Note>
        </Tool>
      </FadeUp>

      <FadeUp>
        <Tool
          step="Watch"
          name="Perch"
          tagline="A watchtower that pages you when your validator is in trouble, not when an RPC endpoint times out."
          color="#B411EE"
          description="One static Rust binary on your own machines, alerting through your own PagerDuty and Telegram. One page for one event, confirmed by independent endpoints, with what the validator's logs say went wrong."
          features={[
            "Delinquency, vote lag, skip rate, disks, kernel advisories and Firedancer's own metrics",
            "An RPC timeout, 429 or 5xx is unknown, never a page",
            "Holds no keypair and never signs or sends a transaction",
            "No account, no hosted service, no telemetry",
          ]}
          links={[
            { label: "Perch on GitHub", href: PERCH_REPO },
            {
              label: "Deployment guide",
              href: `${PERCH_REPO}/blob/main/docs/deployment.md`,
            },
          ]}
        >
          <CommandBlock
            lines={perchCommands}
            copyLabel="Copy Perch install commands"
          />
          <Note>
            About ten minutes on any Linux machine with systemd. The installer
            checks the download against the published checksum and starts
            nothing; one instance can watch every validator you run. Arise
            installs it on every new server.
          </Note>
        </Tool>
      </FadeUp>
    </section>
  );
}
