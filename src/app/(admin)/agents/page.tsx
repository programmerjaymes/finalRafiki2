'use client';

import { useEffect, useState } from 'react';
import PageBreadcrumb from '@/components/PageBreadcrumb';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import Modal from '@/components/common/Modal';
import toast from '@/utils/toast';

type Business = {
  id: string;
  name: string;
  createdAt: string;
  isApproved: boolean;
  commission: number | null;
  paid: boolean;
};

type Agent = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  referralCode: string | null;
  roles: string[];
  businessCount: number;
  totalEarned: number;
  totalPaid: number;
  amountOwed: number;
  businesses: Business[];
};

const money = (n: number) =>
  new Intl.NumberFormat('en-TZ', {
    style: 'currency',
    currency: 'TZS',
    maximumFractionDigits: 0,
  }).format(n || 0);

function normalizeBusinesses(value: unknown): Business[] {
  if (Array.isArray(value)) return value as Business[];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as Business[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewAgent, setViewAgent] = useState<Agent | null>(null);
  const [regenAgent, setRegenAgent] = useState<Agent | null>(null);
  const [regenerating, setRegenerating] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/agents', { cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || 'Unable to load agents');
      }
      const rows = Array.isArray(payload.agents) ? payload.agents : [];
      setAgents(
        rows.map((agent: Agent) => ({
          ...agent,
          businesses: normalizeBusinesses(agent.businesses),
        })),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load agents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const togglePaid = async (business: Business) => {
    const response = await fetch('/api/admin/agents', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId: business.id, paid: !business.paid }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      toast.error(result.error || 'Unable to update commission');
      return;
    }
    toast.success(
      business.paid ? 'Commission marked unpaid' : 'Commission marked paid',
    );
    await load();
    setViewAgent((current) => {
      if (!current) return current;
      return {
        ...current,
        businesses: current.businesses.map((item) =>
          item.id === business.id ? { ...item, paid: !item.paid } : item,
        ),
      };
    });
  };

  const regenerateCode = async () => {
    if (!regenAgent || regenerating) return;
    setRegenerating(true);
    try {
      const response = await fetch('/api/admin/agents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'regenerate-code',
          agentId: regenAgent.id,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Unable to regenerate agent code');
      }
      toast.success(`New code: ${result.referralCode}`);
      setRegenAgent(null);
      await load();
      setViewAgent((current) =>
        current?.id === regenAgent.id
          ? { ...current, referralCode: result.referralCode }
          : current,
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Unable to regenerate agent code',
      );
    } finally {
      setRegenerating(false);
    }
  };

  const copyCode = async (code: string | null) => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Agent code copied');
    } catch {
      toast.error('Unable to copy code');
    }
  };

  const owed = agents.reduce((sum, agent) => sum + (agent.amountOwed || 0), 0);

  return (
    <div>
      <PageBreadcrumb
        items={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: 'Agents' },
        ]}
      />

      <section className="mt-4 rounded-2xl bg-gradient-to-r from-brand-600 via-brand-500 to-brand-600 p-6 text-white shadow-lg">
        <p className="text-sm text-white/70">
          Agent commissions · % of customer bundle paid
        </p>
        <h1 className="mt-1 text-3xl font-bold">Agents & referrals</h1>
        <p className="mt-2 max-w-2xl text-sm text-white/80">
          View each agent&apos;s current code, invited customers, and regenerate
          codes when needed.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <span className="rounded-lg bg-white/15 px-4 py-2">
            {agents.length} agents
          </span>
          <span className="rounded-lg bg-white/15 px-4 py-2">
            Total owed: {money(owed)}
          </span>
        </div>
      </section>

      {loading ? (
        <p className="p-10 text-center text-gray-500">Loading agents…</p>
      ) : (
        <div className="mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="bg-gray-50 text-left text-gray-500 dark:bg-gray-800">
                <tr>
                  <th className="px-4 py-3 font-semibold">Agent</th>
                  <th className="px-4 py-3 font-semibold">Contact</th>
                  <th className="px-4 py-3 font-semibold">Current code</th>
                  <th className="px-4 py-3 font-semibold">Invited</th>
                  <th className="px-4 py-3 font-semibold">Paid</th>
                  <th className="px-4 py-3 font-semibold">Owed</th>
                  <th className="px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {agents.map((agent) => (
                  <tr
                    key={agent.id}
                    className="border-t border-gray-100 dark:border-gray-800"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-gray-900 dark:text-white">
                        {agent.name}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {(agent.roles || []).map((role) => (
                          <span
                            key={role}
                            className="rounded bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                          >
                            {role.replaceAll('_', ' ')}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                      <p>{agent.email || '—'}</p>
                      <p className="text-xs text-gray-500">
                        {agent.phone || 'No phone'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <code className="rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-bold tracking-wide text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
                          {agent.referralCode || '—'}
                        </code>
                        {agent.referralCode ? (
                          <button
                            type="button"
                            onClick={() => void copyCode(agent.referralCode)}
                            className="rounded-lg border border-gray-200 px-2 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                          >
                            Copy
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-gray-900 dark:text-white">
                      {agent.businessCount}
                    </td>
                    <td className="px-4 py-3">{money(agent.totalPaid)}</td>
                    <td
                      className={`px-4 py-3 font-semibold ${
                        agent.amountOwed > 0
                          ? 'text-amber-600'
                          : 'text-gray-900 dark:text-white'
                      }`}
                    >
                      {money(agent.amountOwed)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setViewAgent(agent)}
                          className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-800 dark:bg-white dark:text-gray-900"
                        >
                          View invited
                        </button>
                        <button
                          type="button"
                          onClick={() => setRegenAgent(agent)}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
                        >
                          Regenerate code
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!agents.length ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-10 text-center text-gray-500"
                    >
                      No agents found.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        isOpen={Boolean(viewAgent)}
        title={
          viewAgent
            ? `Invited customers · ${viewAgent.name}`
            : 'Invited customers'
        }
        onClose={() => setViewAgent(null)}
        size="xl"
      >
        {viewAgent ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-gray-50 px-4 py-3 text-sm dark:bg-gray-800">
              <span className="text-gray-500">Current code</span>
              <code className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold tracking-wide text-brand-700 dark:bg-gray-900 dark:text-brand-300">
                {viewAgent.referralCode || '—'}
              </code>
              <span className="text-gray-500">
                {viewAgent.businesses.length} invited
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
              <table className="w-full min-w-[680px] text-sm">
                <thead className="bg-gray-50 text-left text-gray-500 dark:bg-gray-800">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">
                      Invited customer
                    </th>
                    <th className="px-3 py-2.5 font-semibold">Registered</th>
                    <th className="px-3 py-2.5 font-semibold">Approval</th>
                    <th className="px-3 py-2.5 font-semibold">Commission</th>
                    <th className="px-3 py-2.5 font-semibold">Payment</th>
                  </tr>
                </thead>
                <tbody>
                  {viewAgent.businesses.map((business) => (
                    <tr
                      key={business.id}
                      className="border-t border-gray-100 dark:border-gray-800"
                    >
                      <td className="px-3 py-2.5 font-medium text-gray-900 dark:text-white">
                        {business.name}
                      </td>
                      <td className="px-3 py-2.5 text-gray-600 dark:text-gray-300">
                        {new Date(business.createdAt).toLocaleDateString(
                          'en-TZ',
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {business.isApproved ? 'Approved' : 'Pending'}
                      </td>
                      <td className="px-3 py-2.5 font-semibold">
                        {money(business.commission || 0)}
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => void togglePaid(business)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                            business.paid
                              ? 'bg-green-100 text-green-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {business.paid ? 'Paid · reopen' : 'Mark paid'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!viewAgent.businesses.length ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-3 py-8 text-center text-gray-500"
                      >
                        No invited customers yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(regenAgent)}
        title="Regenerate agent code?"
        message={
          regenAgent
            ? `This will replace ${regenAgent.name}'s current code (${regenAgent.referralCode || 'none'}) with a new one. Existing invited customers stay linked, but new registrations must use the new code.`
            : 'Regenerate this agent code?'
        }
        confirmText={regenerating ? 'Regenerating…' : 'Regenerate code'}
        cancelText="Cancel"
        variant="warning"
        onClose={() => {
          if (!regenerating) setRegenAgent(null);
        }}
        onConfirm={() => {
          if (!regenerating) void regenerateCode();
        }}
      />
    </div>
  );
}
