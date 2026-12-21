import React from 'react';
import { X, ShieldCheck, Database, Lock, Server, Terminal, ExternalLink } from 'lucide-react';

interface ArchitectureDocsModalProps {
  onClose: () => void;
}

export const ArchitectureDocsModal: React.FC<ArchitectureDocsModalProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-4xl overflow-hidden my-8">
        
        {/* Modal Header */}
        <div className="bg-slate-900 text-white p-6 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold font-display text-white">
                Hotel Management System — Enterprise SaaS Architecture & Supabase Spec
              </h2>
              <p className="text-xs text-slate-400">
                Multi-tenant data isolation, Row Level Security (RLS), database schema & deployment boundary.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Document Content */}
        <div className="p-6 sm:p-8 space-y-8 max-h-[75vh] overflow-y-auto custom-scrollbar text-slate-800 dark:text-slate-200 text-xs sm:text-sm">
          
          {/* Section 1: System Overview */}
          <section className="space-y-3">
            <h3 className="text-base font-bold font-display text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
              <Server className="w-4 h-4" />
              1. Multi-Tenant Architecture Overview
            </h3>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              The system is built with tenant isolation at the database layer. Each business entity operates under an <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded text-emerald-600">organization_id</code> partition. In production, Supabase PostgreSQL with JWT claim-based Row Level Security (RLS) ensures that employees of Property A can never read or mutate records belonging to Property B.
            </p>
          </section>

          {/* Section 2: PostgreSQL Schema Specification */}
          <section className="space-y-3">
            <h3 className="text-base font-bold font-display text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
              <Database className="w-4 h-4" />
              2. Production PostgreSQL Schema Definition
            </h3>
            <div className="bg-slate-900 text-slate-100 p-4 rounded-2xl font-mono text-xs overflow-x-auto space-y-2 border border-slate-800">
              <p className="text-emerald-400">-- Core Tenant & Property Schema</p>
              <pre>{`CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  abn TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  time_zone TEXT NOT NULL DEFAULT 'Australia/Sydney',
  currency VARCHAR(3) DEFAULT 'AUD',
  check_in_time TIME DEFAULT '14:00',
  check_out_time TIME DEFAULT '10:00'
);

CREATE TABLE room_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  base_price_aud NUMERIC(10, 2) NOT NULL,
  max_occupancy INT NOT NULL
);

CREATE TABLE room_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  room_type_id UUID NOT NULL REFERENCES room_types(id),
  room_number TEXT NOT NULL,
  status VARCHAR(20) DEFAULT 'clean', -- 'clean','dirty','in_cleaning','inspected','out_of_service'
  UNIQUE (property_id, room_number)
);

CREATE TABLE reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES properties(id),
  room_type_id UUID NOT NULL REFERENCES room_types(id),
  room_unit_id UUID REFERENCES room_units(id),
  reference_number TEXT UNIQUE NOT NULL,
  guest_name TEXT NOT NULL,
  guest_email TEXT NOT NULL,
  check_in_date DATE NOT NULL,
  check_out_date DATE NOT NULL,
  total_price_aud NUMERIC(10, 2) NOT NULL,
  deposit_paid_aud NUMERIC(10, 2) DEFAULT 0.00,
  booking_status VARCHAR(20) DEFAULT 'confirmed',
  payment_status VARCHAR(20) DEFAULT 'pending',
  CONSTRAINT valid_date_range CHECK (check_out_date > check_in_date)
);`}</pre>
            </div>
          </section>

          {/* Section 3: Supabase RLS Policies */}
          <section className="space-y-3">
            <h3 className="text-base font-bold font-display text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
              <Lock className="w-4 h-4" />
              3. Row Level Security (RLS) Rules
            </h3>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Every table enables RLS. Staff users inherit their permitted organization context from <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">auth.jwt() -&gt; 'app_metadata' -&gt; 'organization_id'</code>:
            </p>
            <div className="bg-slate-900 text-slate-100 p-4 rounded-2xl font-mono text-xs overflow-x-auto border border-slate-800">
              <pre>{`ALTER TABLE reservations ENABLE ROW LEVEL SECURITY;

-- Staff Read Policy
CREATE POLICY "Staff read own org reservations" ON reservations
  FOR SELECT TO authenticated
  USING (
    property_id IN (
      SELECT id FROM properties 
      WHERE organization_id = (auth.jwt() -> 'app_metadata' ->> 'organization_id')::uuid
    )
  );

-- Guest Direct Booking Policy (Server-side Edge Function verified)
CREATE POLICY "Public insert guest reservation" ON reservations
  FOR INSERT TO anon, authenticated
  WITH CHECK (true);`}</pre>
            </div>
          </section>

          {/* Section 4: Production Integrations & PCI Security */}
          <section className="space-y-3">
            <h3 className="text-base font-bold font-display text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
              <Terminal className="w-4 h-4" />
              4. Payment Provider Boundary (Stripe Connect)
            </h3>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              In production, card details are never captured on Sample servers. Stripe Elements / PaymentIntents handles PCI-DSS compliance. Upon webhook notification (<code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">payment_intent.succeeded</code>), a Supabase Edge Function updates <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">reservations.payment_status = 'paid'</code> and triggers a transactional confirmation email.
            </p>
          </section>

        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-6 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold text-xs rounded-xl shadow-xs"
          >
            Close Spec
          </button>
        </div>

      </div>
    </div>
  );
};
