export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_checks: {
        Row: {
          account_id: string
          check_date: string
          created_at: string
          id: string
          real_balance: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          check_date: string
          created_at?: string
          id?: string
          real_balance: number
          user_id?: string
        }
        Update: {
          account_id?: string
          check_date?: string
          created_at?: string
          id?: string
          real_balance?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_checks_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      account_transactions: {
        Row: {
          account_id: string
          amount: number
          created_at: string
          debt_payment_id: string | null
          description: string | null
          direction: string
          equb_entry_id: string | null
          expense_id: string | null
          id: string
          loan_id: string | null
          loan_repayment_id: string | null
          sale_id: string | null
          supplier_entry_id: string | null
          transfer_id: string | null
          txn_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount: number
          created_at?: string
          debt_payment_id?: string | null
          description?: string | null
          direction: string
          equb_entry_id?: string | null
          expense_id?: string | null
          id?: string
          loan_id?: string | null
          loan_repayment_id?: string | null
          sale_id?: string | null
          supplier_entry_id?: string | null
          transfer_id?: string | null
          txn_date?: string
          user_id?: string
        }
        Update: {
          account_id?: string
          amount?: number
          created_at?: string
          debt_payment_id?: string | null
          description?: string | null
          direction?: string
          equb_entry_id?: string | null
          expense_id?: string | null
          id?: string
          loan_id?: string | null
          loan_repayment_id?: string | null
          sale_id?: string | null
          supplier_entry_id?: string | null
          transfer_id?: string | null
          txn_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_transactions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_transactions_debt_payment_id_fkey"
            columns: ["debt_payment_id"]
            isOneToOne: false
            referencedRelation: "debt_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_transactions_equb_entry_id_fkey"
            columns: ["equb_entry_id"]
            isOneToOne: false
            referencedRelation: "equb_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_transactions_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_transactions_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "personal_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_transactions_loan_repayment_id_fkey"
            columns: ["loan_repayment_id"]
            isOneToOne: false
            referencedRelation: "loan_repayments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_transactions_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "owner_sales_lines"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "account_transactions_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_transactions_supplier_entry_id_fkey"
            columns: ["supplier_entry_id"]
            isOneToOne: false
            referencedRelation: "supplier_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_transactions_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "account_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      account_transfers: {
        Row: {
          amount: number
          created_at: string
          from_account_id: string
          id: string
          note: string | null
          to_account_id: string
          transfer_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          from_account_id: string
          id?: string
          note?: string | null
          to_account_id: string
          transfer_date: string
          user_id?: string
        }
        Update: {
          amount?: number
          created_at?: string
          from_account_id?: string
          id?: string
          note?: string | null
          to_account_id?: string
          transfer_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_transfers_from_account_id_fkey"
            columns: ["from_account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_transfers_to_account_id_fkey"
            columns: ["to_account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_runs: {
        Row: {
          created_at: string
          equb_recorded: number
          expenses_recorded: number
          id: string
          run_on: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          equb_recorded?: number
          expenses_recorded?: number
          id?: string
          run_on: string
          user_id: string
        }
        Update: {
          created_at?: string
          equb_recorded?: number
          expenses_recorded?: number
          id?: string
          run_on?: string
          user_id?: string
        }
        Relationships: []
      }
      credit_readings: {
        Row: {
          credits: number
          id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          credits: number
          id?: string
          read_at?: string
          user_id?: string
        }
        Update: {
          credits?: number
          id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          archived: boolean
          balance_adjusted_on: string | null
          balance_adjustment: number
          created_at: string
          credit_due_on: string | null
          credit_limit: number | null
          id: string
          installment_amount: number | null
          installment_frequency: string | null
          installment_start: string | null
          name: string
          note: string | null
          phone: string | null
          reliability_override: string | null
          title: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          balance_adjusted_on?: string | null
          balance_adjustment?: number
          created_at?: string
          credit_due_on?: string | null
          credit_limit?: number | null
          id?: string
          installment_amount?: number | null
          installment_frequency?: string | null
          installment_start?: string | null
          name: string
          note?: string | null
          phone?: string | null
          reliability_override?: string | null
          title?: string | null
          user_id?: string
        }
        Update: {
          archived?: boolean
          balance_adjusted_on?: string | null
          balance_adjustment?: number
          created_at?: string
          credit_due_on?: string | null
          credit_limit?: number | null
          id?: string
          installment_amount?: number | null
          installment_frequency?: string | null
          installment_start?: string | null
          name?: string
          note?: string | null
          phone?: string | null
          reliability_override?: string | null
          title?: string | null
          user_id?: string
        }
        Relationships: []
      }
      day_closings: {
        Row: {
          cash_in: number
          cash_out: number
          closed_by: string | null
          closed_by_name: string | null
          closing_date: string
          counted_cash: number
          created_at: string
          difference: number | null
          expected_cash: number | null
          id: string
          left_cash: number | null
          note: string | null
          opening_cash: number
          reopened_at: string | null
          taken_out: number
          totals: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cash_in: number
          cash_out: number
          closed_by?: string | null
          closed_by_name?: string | null
          closing_date: string
          counted_cash: number
          created_at?: string
          difference?: never
          expected_cash?: never
          id?: string
          left_cash?: never
          note?: string | null
          opening_cash: number
          reopened_at?: string | null
          taken_out?: number
          totals?: Json | null
          user_id?: string
        }
        Update: {
          cash_in?: number
          cash_out?: number
          closed_by?: string | null
          closed_by_name?: string | null
          closing_date?: string
          counted_cash?: number
          created_at?: string
          difference?: never
          expected_cash?: never
          id?: string
          left_cash?: never
          note?: string | null
          opening_cash?: number
          reopened_at?: string | null
          taken_out?: number
          totals?: Json | null
          user_id?: string
        }
        Relationships: []
      }
      debt_payments: {
        Row: {
          account_id: string | null
          amount: number
          client_request_id: string | null
          created_at: string
          customer_id: string
          id: string
          method: string
          needs_check: boolean
          note: string | null
          paid_on: string
          proof_path: string | null
          recorded_by: string | null
          recorded_by_name: string | null
          synced_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          client_request_id?: string | null
          created_at?: string
          customer_id: string
          id?: string
          method?: string
          needs_check?: boolean
          note?: string | null
          paid_on?: string
          proof_path?: string | null
          recorded_by?: string | null
          recorded_by_name?: string | null
          synced_at?: string | null
          user_id?: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          client_request_id?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          method?: string
          needs_check?: boolean
          note?: string | null
          paid_on?: string
          proof_path?: string | null
          recorded_by?: string | null
          recorded_by_name?: string | null
          synced_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_payments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_records: {
        Row: {
          created_at: string
          record_id: string
          table_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          record_id: string
          table_name: string
          user_id: string
        }
        Update: {
          created_at?: string
          record_id?: string
          table_name?: string
          user_id?: string
        }
        Relationships: []
      }
      equb_entries: {
        Row: {
          account_id: string | null
          amount: number
          created_at: string
          entry_date: string
          group_id: string
          id: string
          kind: string
          note: string | null
          supplier_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          created_at?: string
          entry_date?: string
          group_id: string
          id?: string
          kind: string
          note?: string | null
          supplier_id?: string | null
          user_id?: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          created_at?: string
          entry_date?: string
          group_id?: string
          id?: string
          kind?: string
          note?: string | null
          supplier_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "equb_entries_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equb_entries_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "equb_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equb_entries_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      equb_groups: {
        Row: {
          contribution: number
          created_at: string
          frequency: string
          id: string
          members: number
          name: string
          note: string | null
          start_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contribution?: number
          created_at?: string
          frequency?: string
          id?: string
          members?: number
          name: string
          note?: string | null
          start_date?: string
          user_id?: string
        }
        Update: {
          contribution?: number
          created_at?: string
          frequency?: string
          id?: string
          members?: number
          name?: string
          note?: string | null
          start_date?: string
          user_id?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          account_id: string | null
          amount: number
          category: string
          client_request_id: string | null
          created_at: string
          description: string | null
          expense_date: string
          fixed_expense_id: string | null
          id: string
          method: string
          proof_path: string | null
          spread_days: number
          synced_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          category?: string
          client_request_id?: string | null
          created_at?: string
          description?: string | null
          expense_date?: string
          fixed_expense_id?: string | null
          id?: string
          method?: string
          proof_path?: string | null
          spread_days?: number
          synced_at?: string | null
          user_id?: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          category?: string
          client_request_id?: string | null
          created_at?: string
          description?: string | null
          expense_date?: string
          fixed_expense_id?: string | null
          id?: string
          method?: string
          proof_path?: string | null
          spread_days?: number
          synced_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_fixed_expense_id_fkey"
            columns: ["fixed_expense_id"]
            isOneToOne: false
            referencedRelation: "fixed_expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      fixed_expenses: {
        Row: {
          account_id: string | null
          amount: number
          category: string
          created_at: string
          frequency: string
          id: string
          last_recorded_on: string | null
          method: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          category?: string
          created_at?: string
          frequency?: string
          id?: string
          last_recorded_on?: string | null
          method?: string
          name: string
          user_id?: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          category?: string
          created_at?: string
          frequency?: string
          id?: string
          last_recorded_on?: string | null
          method?: string
          name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fixed_expenses_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_repayments: {
        Row: {
          account_id: string | null
          amount: number
          created_at: string
          id: string
          loan_id: string
          method: string
          note: string | null
          paid_on: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          created_at?: string
          id?: string
          loan_id: string
          method?: string
          note?: string | null
          paid_on?: string
          user_id?: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          created_at?: string
          id?: string
          loan_id?: string
          method?: string
          note?: string | null
          paid_on?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loan_repayments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_repayments_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "personal_loans"
            referencedColumns: ["id"]
          },
        ]
      }
      money_accounts: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          nickname: string | null
          opening_balance: number
          show_on_statement: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          name: string
          nickname?: string | null
          opening_balance?: number
          show_on_statement?: boolean
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          nickname?: string | null
          opening_balance?: number
          show_on_statement?: boolean
          user_id?: string
        }
        Relationships: []
      }
      payment_allocations: {
        Row: {
          amount: number
          created_at: string
          id: string
          payment_id: string
          sale_item_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          payment_id: string
          sale_item_id: string
          user_id?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          payment_id?: string
          sale_item_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "debt_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_sale_item_id_fkey"
            columns: ["sale_item_id"]
            isOneToOne: false
            referencedRelation: "owner_sales_lines"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "payment_allocations_sale_item_id_fkey"
            columns: ["sale_item_id"]
            isOneToOne: false
            referencedRelation: "sale_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_sale_item_id_fkey"
            columns: ["sale_item_id"]
            isOneToOne: false
            referencedRelation: "sale_items_read"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_promises: {
        Row: {
          amount: number
          created_at: string
          customer_id: string
          id: string
          made_on: string
          note: string | null
          promised_on: string
          recorded_by: string | null
          recorded_by_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          customer_id: string
          id?: string
          made_on?: string
          note?: string | null
          promised_on: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          user_id?: string
        }
        Update: {
          amount?: number
          created_at?: string
          customer_id?: string
          id?: string
          made_on?: string
          note?: string | null
          promised_on?: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_promises_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_sms: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          debt_payment_id: string | null
          id: string
          method: string
          received_on: string
          reference: string
          sale_id: string | null
          sender: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          debt_payment_id?: string | null
          id?: string
          method: string
          received_on: string
          reference: string
          sale_id?: string | null
          sender?: string | null
          user_id?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          debt_payment_id?: string | null
          id?: string
          method?: string
          received_on?: string
          reference?: string
          sale_id?: string | null
          sender?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_sms_debt_payment_id_fkey"
            columns: ["debt_payment_id"]
            isOneToOne: true
            referencedRelation: "debt_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_sms_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "owner_sales_lines"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "payment_sms_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_loans: {
        Row: {
          account_id: string | null
          amount: number
          borrower_name: string
          created_at: string
          customer_id: string | null
          due_on: string | null
          id: string
          lent_on: string
          needs_check: boolean
          note: string | null
          phone: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          borrower_name: string
          created_at?: string
          customer_id?: string | null
          due_on?: string | null
          id?: string
          lent_on?: string
          needs_check?: boolean
          note?: string | null
          phone?: string | null
          user_id?: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          borrower_name?: string
          created_at?: string
          customer_id?: string | null
          due_on?: string | null
          id?: string
          lent_on?: string
          needs_check?: boolean
          note?: string | null
          phone?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_loans_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personal_loans_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_payments: {
        Row: {
          amount: number
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          method: string
          months: number
          owner_id: string
          paid_from: string | null
          paid_until: string | null
          reference: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          method: string
          months: number
          owner_id: string
          paid_from?: string | null
          paid_until?: string | null
          reference: string
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          method?: string
          months?: number
          owner_id?: string
          paid_from?: string | null
          paid_until?: string | null
          reference?: string
          status?: string
        }
        Relationships: []
      }
      plan_settings: {
        Row: {
          bank_account: string | null
          id: boolean
          monthly_price: number
          payee_name: string | null
          telebirr_number: string | null
          trial_days: number
        }
        ComputedFields: never
        Insert: {
          bank_account?: string | null
          id?: boolean
          monthly_price: number
          payee_name?: string | null
          telebirr_number?: string | null
          trial_days: number
        }
        Update: {
          bank_account?: string | null
          id?: boolean
          monthly_price?: number
          payee_name?: string | null
          telebirr_number?: string | null
          trial_days?: number
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      product_ranking_links: {
        Row: {
          created_at: string
          id: string
          product_id: string
          sale_item_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          sale_item_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          sale_item_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_ranking_links_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "low_stock_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ranking_links_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ranking_links_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products_read"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ranking_links_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "sale_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ranking_links_sale_item_id_fkey"
            columns: ["sale_item_id"]
            isOneToOne: true
            referencedRelation: "owner_sales_lines"
            referencedColumns: ["item_id"]
          },
          {
            foreignKeyName: "product_ranking_links_sale_item_id_fkey"
            columns: ["sale_item_id"]
            isOneToOne: true
            referencedRelation: "sale_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ranking_links_sale_item_id_fkey"
            columns: ["sale_item_id"]
            isOneToOne: true
            referencedRelation: "sale_items_read"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          aliases: string[]
          barcode: string | null
          bulk_unit_name: string | null
          category: string | null
          created_at: string
          expiry_date: string | null
          id: string
          low_stock_alert: number
          name: string
          stock: number
          unit: string
          unit_cost: number
          unit_price: number
          units_per_bulk: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          barcode?: string | null
          bulk_unit_name?: string | null
          category?: string | null
          created_at?: string
          expiry_date?: string | null
          id?: string
          low_stock_alert?: number
          name: string
          stock?: number
          unit?: string
          unit_cost?: number
          unit_price?: number
          units_per_bulk?: number | null
          user_id?: string
        }
        Update: {
          aliases?: string[]
          barcode?: string | null
          bulk_unit_name?: string | null
          category?: string | null
          created_at?: string
          expiry_date?: string | null
          id?: string
          low_stock_alert?: number
          name?: string
          stock?: number
          unit?: string
          unit_cost?: number
          unit_price?: number
          units_per_bulk?: number | null
          user_id?: string
        }
        Relationships: []
      }
      profit_box_entries: {
        Row: {
          amount: number
          created_at: string
          entry_date: string
          id: string
          kind: string
          note: string | null
          user_id: string
          venture_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          entry_date?: string
          id?: string
          kind: string
          note?: string | null
          user_id?: string
          venture_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          entry_date?: string
          id?: string
          kind?: string
          note?: string | null
          user_id?: string
          venture_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profit_box_entries_venture_id_fkey"
            columns: ["venture_id"]
            isOneToOne: false
            referencedRelation: "ventures"
            referencedColumns: ["id"]
          },
        ]
      }
      push_devices: {
        Row: {
          created_at: string
          id: string
          lang: string
          owner_id: string
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lang?: string
          owner_id?: string
          token: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          lang?: string
          owner_id?: string
          token?: string
          user_id?: string
        }
        Relationships: []
      }
      record_history: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          customer_id: string | null
          id: string
          old_row: NonNullable<Json>
          record_id: string
          record_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          customer_id?: string | null
          id?: string
          old_row: NonNullable<Json>
          record_id: string
          record_type: string
          user_id: string
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          customer_id?: string | null
          id?: string
          old_row?: NonNullable<Json>
          record_id?: string
          record_type?: string
          user_id?: string
        }
        Relationships: []
      }
      recurring_payment_events: {
        Row: {
          account_id: string | null
          amount: number
          created_at: string
          due_on: string
          equb_entry_id: string | null
          expense_id: string | null
          id: string
          method: string | null
          rule_id: string | null
          rule_name: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          created_at?: string
          due_on: string
          equb_entry_id?: string | null
          expense_id?: string | null
          id?: string
          method?: string | null
          rule_id?: string | null
          rule_name: string
          status: string
          user_id: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          created_at?: string
          due_on?: string
          equb_entry_id?: string | null
          expense_id?: string | null
          id?: string
          method?: string | null
          rule_id?: string | null
          rule_name?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_payment_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_payment_events_equb_entry_id_fkey"
            columns: ["equb_entry_id"]
            isOneToOne: false
            referencedRelation: "equb_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_payment_events_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_payment_events_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "recurring_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_rules: {
        Row: {
          amount: number
          authorized: boolean
          authorized_at: string | null
          authorized_by: string | null
          category: string
          created_at: string
          enabled: boolean
          end_on: string | null
          equb_group_id: string | null
          every_n: number
          fixed_expense_id: string | null
          frequency: string
          id: string
          kind: string
          last_status: string
          name: string
          next_on: string
          occurrence: number
          sources: NonNullable<Json>
          start_on: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          authorized?: boolean
          authorized_at?: string | null
          authorized_by?: string | null
          category?: string
          created_at?: string
          enabled?: boolean
          end_on?: string | null
          equb_group_id?: string | null
          every_n?: number
          fixed_expense_id?: string | null
          frequency?: string
          id?: string
          kind?: string
          last_status?: string
          name: string
          next_on?: string
          occurrence?: number
          sources?: NonNullable<Json>
          start_on?: string
          user_id?: string
        }
        Update: {
          amount?: number
          authorized?: boolean
          authorized_at?: string | null
          authorized_by?: string | null
          category?: string
          created_at?: string
          enabled?: boolean
          end_on?: string | null
          equb_group_id?: string | null
          every_n?: number
          fixed_expense_id?: string | null
          frequency?: string
          id?: string
          kind?: string
          last_status?: string
          name?: string
          next_on?: string
          occurrence?: number
          sources?: NonNullable<Json>
          start_on?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_rules_equb_group_id_fkey"
            columns: ["equb_group_id"]
            isOneToOne: true
            referencedRelation: "equb_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rules_fixed_expense_id_fkey"
            columns: ["fixed_expense_id"]
            isOneToOne: true
            referencedRelation: "fixed_expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      reorder_items: {
        Row: {
          created_at: string
          id: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      sale_items: {
        Row: {
          created_at: string
          id: string
          item_name: string
          item_name_am: string | null
          line_total_birr: number | null
          product_id: string | null
          quantity: number
          quantity_precise: number | null
          sale_id: string
          unit: string | null
          unit_cost: number
          unit_price: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_name: string
          item_name_am?: string | null
          line_total_birr?: number | null
          product_id?: string | null
          quantity: number
          quantity_precise?: number | null
          sale_id: string
          unit?: string | null
          unit_cost?: number
          unit_price: number
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          item_name?: string
          item_name_am?: string | null
          line_total_birr?: number | null
          product_id?: string | null
          quantity?: number
          quantity_precise?: number | null
          sale_id?: string
          unit?: string | null
          unit_cost?: number
          unit_price?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "low_stock_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products_read"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "sale_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "owner_sales_lines"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          account_id: string | null
          client_request_id: string | null
          created_at: string
          customer_id: string | null
          id: string
          late_entry: boolean
          note: string | null
          payment_method: string
          recorded_by: string | null
          recorded_by_name: string | null
          sale_date: string
          synced_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          client_request_id?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          late_entry?: boolean
          note?: string | null
          payment_method: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          sale_date?: string
          synced_at?: string | null
          user_id?: string
        }
        Update: {
          account_id?: string | null
          client_request_id?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          late_entry?: boolean
          note?: string | null
          payment_method?: string
          recorded_by?: string | null
          recorded_by_name?: string | null
          sale_date?: string
          synced_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      sent_alerts: {
        Row: {
          created_at: string
          kind: string
          record_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind: string
          record_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          kind?: string
          record_id?: string
          user_id?: string
        }
        Relationships: []
      }
      session_devices: {
        Row: {
          device: string
          last_seen_at: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          device: string
          last_seen_at?: string
          session_id: string
          user_id: string
        }
        Update: {
          device?: string
          last_seen_at?: string
          session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      shop_backups: {
        Row: {
          backup_date: string
          completed_at: string | null
          created_at: string
          folder: string
          id: string
          manifest_path: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          backup_date: string
          completed_at?: string | null
          created_at?: string
          folder: string
          id?: string
          manifest_path?: string | null
          status?: string
          user_id: string
        }
        Update: {
          backup_date?: string
          completed_at?: string | null
          created_at?: string
          folder?: string
          id?: string
          manifest_path?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      shop_members: {
        Row: {
          created_at: string
          display_name: string | null
          email: string
          id: string
          member_id: string | null
          owner_id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          email: string
          id?: string
          member_id?: string | null
          owner_id?: string
          role?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string
          id?: string
          member_id?: string | null
          owner_id?: string
          role?: string
        }
        Relationships: []
      }
      shop_profile: {
        Row: {
          address: string | null
          backup_frequency: string
          business_type: string
          business_type_chosen: boolean
          chat_template: string | null
          closing_reminder_hour: number | null
          currency: string
          daily_net_profit: boolean
          dashboard_hidden: string[]
          date_format: string
          default_credit_limit: number
          expense_categories: string[]
          large_balance_threshold: number
          last_backup_at: string | null
          logo_path: string | null
          message_shop_name: string | null
          modules: NonNullable<Json>
          notifications: NonNullable<Json>
          owner_id: string
          payment_methods: string[]
          phone: string | null
          receipt_footer: string | null
          receipt_header: string | null
          setup_finished_at: string | null
          sms_template: string | null
          statement_payment_details: string | null
          store_name: string | null
          tin: string | null
          updated_at: string
          whatsapp_template: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          backup_frequency?: string
          business_type?: string
          business_type_chosen?: boolean
          chat_template?: string | null
          closing_reminder_hour?: number | null
          currency?: string
          daily_net_profit?: boolean
          dashboard_hidden?: string[]
          date_format?: string
          default_credit_limit?: number
          expense_categories?: string[]
          large_balance_threshold?: number
          last_backup_at?: string | null
          logo_path?: string | null
          message_shop_name?: string | null
          modules?: NonNullable<Json>
          notifications?: NonNullable<Json>
          owner_id?: string
          payment_methods?: string[]
          phone?: string | null
          receipt_footer?: string | null
          receipt_header?: string | null
          setup_finished_at?: string | null
          sms_template?: string | null
          statement_payment_details?: string | null
          store_name?: string | null
          tin?: string | null
          updated_at?: string
          whatsapp_template?: string | null
        }
        Update: {
          address?: string | null
          backup_frequency?: string
          business_type?: string
          business_type_chosen?: boolean
          chat_template?: string | null
          closing_reminder_hour?: number | null
          currency?: string
          daily_net_profit?: boolean
          dashboard_hidden?: string[]
          date_format?: string
          default_credit_limit?: number
          expense_categories?: string[]
          large_balance_threshold?: number
          last_backup_at?: string | null
          logo_path?: string | null
          message_shop_name?: string | null
          modules?: NonNullable<Json>
          notifications?: NonNullable<Json>
          owner_id?: string
          payment_methods?: string[]
          phone?: string | null
          receipt_footer?: string | null
          receipt_header?: string | null
          setup_finished_at?: string | null
          sms_template?: string | null
          statement_payment_details?: string | null
          store_name?: string | null
          tin?: string | null
          updated_at?: string
          whatsapp_template?: string | null
        }
        Relationships: []
      }
      shop_role_permissions: {
        Row: {
          delete_records: boolean
          edit_stock: boolean
          export_data: boolean
          owner_id: string
          record_credit: boolean
          role: string
          see_credit: boolean
          see_profit: boolean
        }
        ComputedFields: never
        Insert: {
          delete_records?: boolean
          edit_stock?: boolean
          export_data?: boolean
          owner_id?: string
          record_credit?: boolean
          role: string
          see_credit?: boolean
          see_profit?: boolean
        }
        Update: {
          delete_records?: boolean
          edit_stock?: boolean
          export_data?: boolean
          owner_id?: string
          record_credit?: boolean
          role?: string
          see_credit?: boolean
          see_profit?: boolean
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          bulk_price: number | null
          bulk_qty: number | null
          created_at: string
          expiry_date: string | null
          id: string
          kind: string
          moved_on: string
          note: string | null
          product_id: string
          quantity: number
          sale_id: string | null
          supplier_entry_id: string | null
          unit_cost: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bulk_price?: number | null
          bulk_qty?: number | null
          created_at?: string
          expiry_date?: string | null
          id?: string
          kind: string
          moved_on?: string
          note?: string | null
          product_id: string
          quantity: number
          sale_id?: string | null
          supplier_entry_id?: string | null
          unit_cost?: number | null
          user_id?: string
        }
        Update: {
          bulk_price?: number | null
          bulk_qty?: number | null
          created_at?: string
          expiry_date?: string | null
          id?: string
          kind?: string
          moved_on?: string
          note?: string | null
          product_id?: string
          quantity?: number
          sale_id?: string | null
          supplier_entry_id?: string | null
          unit_cost?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "low_stock_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products_read"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "sale_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "owner_sales_lines"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "stock_movements_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_supplier_entry_id_fkey"
            columns: ["supplier_entry_id"]
            isOneToOne: false
            referencedRelation: "supplier_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_entries: {
        Row: {
          account_id: string | null
          amount: number
          created_at: string
          entry_date: string
          equb_entry_id: string | null
          id: string
          kind: string
          method: string | null
          note: string | null
          product_id: string | null
          quantity: number | null
          supplier_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          created_at?: string
          entry_date?: string
          equb_entry_id?: string | null
          id?: string
          kind: string
          method?: string | null
          note?: string | null
          product_id?: string | null
          quantity?: number | null
          supplier_id: string
          user_id?: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          created_at?: string
          entry_date?: string
          equb_entry_id?: string | null
          id?: string
          kind?: string
          method?: string | null
          note?: string | null
          product_id?: string | null
          quantity?: number | null
          supplier_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_entries_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_entries_equb_entry_id_fkey"
            columns: ["equb_entry_id"]
            isOneToOne: false
            referencedRelation: "equb_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_entries_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "low_stock_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_entries_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_entries_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products_read"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_entries_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "sale_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_entries_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          created_at: string
          id: string
          name: string
          note: string | null
          phone: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          note?: string | null
          phone?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          phone?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          shop_owner_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          shop_owner_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          shop_owner_id?: string
          user_id?: string
        }
        Relationships: []
      }
      ventures: {
        Row: {
          created_at: string
          id: string
          name: string
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          note?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      low_stock_products: {
        Row: {
          aliases: string[] | null
          barcode: string | null
          bulk_unit_name: string | null
          category: string | null
          created_at: string | null
          expiry_date: string | null
          id: string | null
          low_stock_alert: number | null
          name: string | null
          stock: number | null
          unit: string | null
          unit_cost: number | null
          unit_price: number | null
          units_per_bulk: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          aliases?: string[] | null
          barcode?: string | null
          bulk_unit_name?: string | null
          category?: string | null
          created_at?: string | null
          expiry_date?: string | null
          id?: string | null
          low_stock_alert?: number | null
          name?: string | null
          stock?: number | null
          unit?: string | null
          unit_cost?: never
          unit_price?: number | null
          units_per_bulk?: number | null
          user_id?: string | null
        }
        Update: {
          aliases?: string[] | null
          barcode?: string | null
          bulk_unit_name?: string | null
          category?: string | null
          created_at?: string | null
          expiry_date?: string | null
          id?: string | null
          low_stock_alert?: number | null
          name?: string | null
          stock?: number | null
          unit?: string | null
          unit_cost?: never
          unit_price?: number | null
          units_per_bulk?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      owner_sales_lines: {
        Row: {
          cost_total: number | null
          customer_id: string | null
          customer_name: string | null
          item_id: string | null
          item_name: string | null
          item_name_am: string | null
          payment_method: string | null
          profit: number | null
          quantity: number | null
          recorded_at: string | null
          recorded_by: string | null
          recorded_by_name: string | null
          sale_date: string | null
          sale_id: string | null
          selling_total: number | null
          unit: string | null
          unit_cost: number | null
          unit_price: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      products_read: {
        Row: {
          aliases: string[] | null
          barcode: string | null
          bulk_unit_name: string | null
          category: string | null
          created_at: string | null
          expiry_date: string | null
          id: string | null
          low_stock_alert: number | null
          name: string | null
          stock: number | null
          unit: string | null
          unit_cost: number | null
          unit_price: number | null
          units_per_bulk: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          aliases?: string[] | null
          barcode?: string | null
          bulk_unit_name?: string | null
          category?: string | null
          created_at?: string | null
          expiry_date?: string | null
          id?: string | null
          low_stock_alert?: number | null
          name?: string | null
          stock?: number | null
          unit?: string | null
          unit_cost?: never
          unit_price?: number | null
          units_per_bulk?: number | null
          user_id?: string | null
        }
        Update: {
          aliases?: string[] | null
          barcode?: string | null
          bulk_unit_name?: string | null
          category?: string | null
          created_at?: string | null
          expiry_date?: string | null
          id?: string | null
          low_stock_alert?: number | null
          name?: string | null
          stock?: number | null
          unit?: string | null
          unit_cost?: never
          unit_price?: number | null
          units_per_bulk?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      sale_items_read: {
        Row: {
          created_at: string | null
          id: string | null
          item_name: string | null
          item_name_am: string | null
          line_total_birr: number | null
          product_id: string | null
          quantity: number | null
          quantity_precise: number | null
          sale_id: string | null
          unit: string | null
          unit_cost: number | null
          unit_price: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string | null
          item_name?: string | null
          item_name_am?: string | null
          line_total_birr?: number | null
          product_id?: string | null
          quantity?: number | null
          quantity_precise?: number | null
          sale_id?: string | null
          unit?: string | null
          unit_cost?: never
          unit_price?: number | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string | null
          item_name?: string | null
          item_name_am?: string | null
          line_total_birr?: number | null
          product_id?: string | null
          quantity?: number | null
          quantity_precise?: number | null
          sale_id?: string | null
          unit?: string | null
          unit_cost?: never
          unit_price?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "low_stock_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products_read"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "sale_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "owner_sales_lines"
            referencedColumns: ["sale_id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_products: {
        Row: {
          aliases: string[] | null
          barcode: string | null
          bulk_unit_name: string | null
          category: string | null
          created_at: string | null
          expiry_date: string | null
          id: string | null
          low_stock_alert: number | null
          name: string | null
          sold_count: number | null
          stock: number | null
          unit: string | null
          unit_cost: number | null
          unit_price: number | null
          units_per_bulk: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      adjust_product_stock: {
        Args: { p_note: string; p_product_id: string; p_stock: number }
        Returns: undefined
      }
      auto_record_equb: {
        Args: { p_today?: string }
        Returns: {
          n: number
          owner: string
        }[]
      }
      auto_record_fixed_expenses: {
        Args: { p_today?: string }
        Returns: number
      }
      claim_staff_invite: { Args: Record<PropertyKey, never>; Returns: string }
      close_day: {
        Args: {
          p_cash_in: number
          p_cash_out: number
          p_counted: number
          p_day: string
          p_note: string
          p_opening: number
          p_taken: number
        }
        Returns: string
      }
      create_sale:
        | {
            Args: {
              p_customer_id: string
              p_items: Json
              p_note: string
              p_payment_method: string
              p_sale_date: string
            }
            Returns: string
          }
        | {
            Args: {
              p_account_id: string
              p_customer_id: string
              p_items: Json
              p_note: string
              p_payment_method: string
              p_sale_date: string
            }
            Returns: string
          }
      create_stock_product: {
        Args: {
          p_name: string
          p_quantity: number
          p_unit: string
          p_unit_cost: number
          p_unit_price: number
        }
        Returns: string
      }
      customer_credit_deadlines: {
        Args: { p_owner: string; p_today: string }
        Returns: {
          balance: number
          customer_id: string
          customer_name: string
          due_on: string
        }[]
      }
      day_cash_totals: {
        Args: { p_from: string; p_owner: string; p_to: string }
        Returns: Json
      }
      day_closing_state: { Args: { p_day: string }; Returns: Json }
      decide_plan_payment: {
        Args: { p_approve: boolean; p_id: string }
        Returns: string
      }
      delete_recurring_event: {
        Args: { p_event_id: string }
        Returns: undefined
      }
      demo_data_status: { Args: Record<PropertyKey, never>; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_products: { Args: { p_rows: Json }; Returns: Json }
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      load_demo_data: { Args: { p_lang?: string }; Returns: undefined }
      my_devices: {
        Args: Record<PropertyKey, never>
        Returns: {
          device: string
          id: string
          is_current: boolean
          last_used_at: string
        }[]
      }
      my_plan: {
        Args: Record<PropertyKey, never>
        Returns: {
          is_admin: boolean
          paid_until: string
          trial_ends: string
          waiting: number
        }[]
      }
      my_sessions: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          is_current: boolean
          last_used_at: string
          signed_in_at: string
          user_agent: string
        }[]
      }
      normalize_et_phone: { Args: { p: string }; Returns: string }
      note_device: { Args: { p_device: string }; Returns: undefined }
      plan_shops: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          joined_on: string
          owner_id: string
          paid_until: string
          shop_name: string
          trial_ends: string
        }[]
      }
      plan_trial_end: { Args: { p_owner: string }; Returns: string }
      process_recurring_payments: {
        Args: { p_kind?: string; p_owner?: string; p_today: string }
        Returns: number
      }
      product_daily_sales: {
        Args: { p_from: string; p_product: string; p_to: string }
        Returns: {
          cost: number
          quantity: number
          revenue: number
          sale_date: string
        }[]
      }
      product_profit_totals: {
        Args: { p_from: string; p_to: string }
        Returns: {
          cost: number
          created_on: string
          first_sold_on: string
          last_sold_on: string
          line_count: number
          loss: number
          name: string
          product_id: string
          quantity: number
          revenue: number
          stock: number
          unit: string
          unit_price: number
        }[]
      }
      ranking_product_suggestions: {
        Args: { p_name: string }
        Returns: {
          id: string
          name: string
          unit: string
        }[]
      }
      record_debt_payment: {
        Args: {
          p_account_id: string
          p_allocations?: Json
          p_amount: number
          p_customer_id: string
          p_method: string
          p_note: string
          p_paid_on: string
        }
        Returns: string
      }
      recurring_date: {
        Args: {
          p_every: number
          p_frequency: string
          p_occurrence: number
          p_start: string
        }
        Returns: string
      }
      remove_demo_data: { Args: Record<PropertyKey, never>; Returns: undefined }
      run_daily_automation: { Args: { p_today?: string }; Returns: undefined }
      run_my_recurring_payments: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      save_entry: {
        Args: {
          p_data: Json
          p_kind: string
          p_late?: boolean
          p_made_at?: string
          p_request_id: string
        }
        Returns: string
      }
      save_sale: {
        Args: {
          p_account_id?: string
          p_customer_id: string
          p_items: Json
          p_note: string
          p_payment_method: string
          p_request_id: string
          p_sale_date: string
          p_sale_id: string
        }
        Returns: string
      }
      set_customer_credit_balance: {
        Args: { p_balance: number; p_customer_id: string }
        Returns: undefined
      }
      shop_can: { Args: { area: string }; Returns: boolean }
      shop_can_delete: { Args: Record<PropertyKey, never>; Returns: boolean }
      shop_can_write: { Args: Record<PropertyKey, never>; Returns: boolean }
      shop_owner_id: { Args: Record<PropertyKey, never>; Returns: string }
      shop_role: { Args: Record<PropertyKey, never>; Returns: string }
      statement_accounts: {
        Args: Record<PropertyKey, never>
        Returns: {
          kind: string
          nickname: string
          number: string
        }[]
      }
      stock_reconciliation: {
        Args: Record<PropertyKey, never>
        Returns: {
          deducted_quantity: number
          expected_stock: number
          name: string
          product_id: string
          sold_quantity: number
          stock: number
          unlinked_lines: number
        }[]
      }
      submit_plan_payment: {
        Args: { p_method: string; p_months: number; p_reference: string }
        Returns: string
      }
      unlinked_product_sales: {
        Args: { p_from: string; p_offset?: number; p_to: string }
        Returns: {
          cost: number
          id: string
          item_name: string
          revenue: number
          sale_date: string
          total_count: number
        }[]
      }
      update_credit_debt_item: {
        Args: { p_item_id: string; p_item_name: string; p_unit_price: number }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "manager" | "cashier" | "stock" | "viewer"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["manager", "cashier", "stock", "viewer"],
    },
  },
} as const
