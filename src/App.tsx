import { Film, Shield, Terminal, Database, Radio, Globe } from 'lucide-react';

const modules = [
  { icon: Film, title: 'Catalog & Delivery', text: 'Movies, series, parts, episodes, Mode A direct file_id & Mode B channel post links.' },
  { icon: Shield, title: 'Telegram Admin & RBAC', text: 'Owner, Admin, and Moderator roles inside /admin with activity auditing.' },
  { icon: Database, title: 'PostgreSQL + Prisma', text: '19 relational models with unique constraints, indexes, and SQL migration.' },
  { icon: Radio, title: 'Subscriptions & Ads', text: 'Bot API channel validation, getChatMember checks, and rate-limited broadcasts.' },
  { icon: Globe, title: 'Uzbek & Russian', text: 'Full bilingual menus, keyboards, errors, and PostgreSQL-backed preference.' },
  { icon: Terminal, title: 'Render Ready', text: 'Polling and secret-verified webhook modes, /health check, and render.yaml.' },
];

export default function App() {
  return (
    <main className="min-h-screen bg-[#07050c] text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-4xl border border-purple-500/20 bg-gradient-to-b from-[#130b24] to-[#0a0712] rounded-2xl p-8 md:p-12 shadow-2xl shadow-purple-950/40">
        <div className="flex items-center gap-4 mb-6">
          <div className="h-12 w-12 rounded-xl bg-purple-600/20 border border-purple-400/30 flex items-center justify-center text-purple-300">
            <Film className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white">PLAYX KINO</h1>
            <p className="text-sm text-purple-300/80">Telegram Movie Bot Backend Repository</p>
          </div>
        </div>

        <p className="text-zinc-300 leading-relaxed mb-8">
          All user and administrator interactions run exclusively inside <span className="text-white font-medium">Telegram</span>.
          There is no Mini App, no external movie website, and no web admin dashboard. Deploy this repository directly to Render using <code className="text-purple-300 bg-purple-950/60 px-2 py-0.5 rounded">render.yaml</code>.
        </p>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          {modules.map(({ icon: Icon, title, text }) => (
            <div
              key={title}
              className="rounded-xl border border-purple-500/15 bg-black/40 p-4"
            >
              <Icon className="h-5 w-5 text-purple-400 mb-2" />
              <h2 className="text-sm font-semibold text-white mb-1">{title}</h2>
              <p className="text-xs text-zinc-400 leading-relaxed">{text}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-zinc-800 bg-black/60 p-4 font-mono text-xs text-zinc-300 space-y-1">
          <div className="text-purple-300 mb-2">Quick Start &amp; Verification</div>
          <div>npm install &amp;&amp; npx prisma generate</div>
          <div>npm test</div>
          <div>npm run bot:build &amp;&amp; npm run bot:start</div>
        </div>
      </div>
    </main>
  );
}
