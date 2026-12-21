import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ApiRentalStatus,
  Bill,
  CartItem,
  Customer,
  DepositEntry,
  PaginatedResponse } from
'../types';
import { API_URL } from '../utils/config';
import { getAuthHeaders } from '../utils/auth';
import { getPhotoUrl, toDiscountPercent } from '../utils/format';
import { getCached, setCache, isFresh } from '../utils/apiCache';

interface UseRentalsOptions {
  search?: string;
  status?: 'all' | ApiRentalStatus;
  enabled?: boolean;
  page?: number;
  pageSize?: number;
}

export interface RentalStats {
  total?: number;
  open?: number;
  returned?: number;
  overdue?: number;
  closed?: number;
  unpaid?: number;
  cancelled?: number;
}

interface UseRentalsReturn {
  rentals: Bill[];
  loading: boolean;
  /** True while a background refresh is in flight (no spinner shown). */
  refreshing: boolean;
  error: string | null;
  totalCount: number;
  currentPage: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
  stats: RentalStats;
  refetch: (opts?: {quiet?: boolean;}) => Promise<void>;
  /** Re-fetch a single rental and swap it into the list in place. */
  refreshRental: (apiId?: number | null) => Promise<Bill | null>;
  setPage: (page: number) => void;
}

function mapApiStatus(status: string): Bill['rentalStatus'] {
  switch (status.toLowerCase()) {
    case 'closed':
      return 'closed';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    case 'returned':
      return 'partially_closed';
    case 'active':
      return 'open';
    case 'overdue':
      return 'open';
    default:
      return 'open';
  }
}

export function extractMachineData(
  raw: any,
  fallbackNumbers?: string[]
): { machineNumber: string | null; machineNumbers: string[] } {
  let machineNumbers: string[] = [];

  if (Array.isArray(raw?.machine_numbers)) {
    machineNumbers = raw.machine_numbers
      .map((m: any) => String(m ?? '').trim())
      .filter((m: string) => m.length > 0);
  } else if (Array.isArray(raw?.machines) && raw.machines.length > 0) {
    machineNumbers = raw.machines
      .map((m: any) => String(m?.machine_number ?? '').trim())
      .filter((m: string) => m.length > 0);
  } else if (typeof raw?.machine_number === 'string' && raw.machine_number.trim()) {
    machineNumbers = raw.machine_number
      .split(',')
      .map((m: string) => m.trim())
      .filter((m: string) => m.length > 0);
  } else if (Array.isArray(fallbackNumbers) && fallbackNumbers.length > 0) {
    machineNumbers = fallbackNumbers
      .map((m) => String(m ?? '').trim())
      .filter((m) => m.length > 0);
  }

  const machineNumber =
    typeof raw?.machine_number === 'string' && raw.machine_number.trim()
      ? raw.machine_number.trim()
      : machineNumbers.length > 0
      ? machineNumbers.join(', ')
      : null;

  return { machineNumber, machineNumbers };
}

function mapRentalItem(raw: any): CartItem {
  const { machineNumber, machineNumbers } = extractMachineData(raw);
  return {
    product: {
      id: String(raw.product || ''),
      name: raw.product_name || '',
      category: 'Heavy Equipment' as any,
      listingType: 'rent',
      salePrice: 0,
      rentPricePerDay: parseFloat(raw.price ?? 0),
      stock: 0,
      itemCode: raw.product_item_number || undefined
    },
    quantity: raw.quantity || 1,
    type: 'rent',
    rentalDays: raw.rental_days || 1,
    borrowedDate: raw.rental_start_date || '',
    expectedReturnDate: raw.rental_end_date || '',
    actualReturnDate: raw.returned_date || undefined,
    actualReturnTime: raw.returned_time || undefined,
    status: raw.is_returned ? 'returned' : 'active',
    apiItemId: raw.id || undefined,
    rentalFee:
    raw.rental_fee !== undefined && raw.rental_fee !== null ?
    parseFloat(raw.rental_fee) :
    undefined,
    machineNumber,
    machineNumbers
  };
}

function mapDepositTransaction(raw: any): DepositEntry & {type?: string;} {
  const pm = raw.payment_method || 'cash';
  return {
    amount: parseFloat(raw.amount ?? 0),
    date: raw.transaction_date || '',
    note:
    raw.notes || (raw.transaction_type === 'deposit' ? 'Deposit' : 'Refund'),
    paymentMethod: pm,
    payment_method: pm
  };
}

function mapRentalFine(raw: any) {
  return {
    id: raw.id,
    reason: raw.reason || '',
    fine: parseFloat(raw.fine ?? 0),
    created_at: raw.created_at
  };
}

export function mapApiRental(raw: any, options?: { forceCancelled?: boolean }): Bill {
  const items: CartItem[] = (raw.items || []).map(mapRentalItem);
  const billMachines = extractMachineData(
    raw,
    items.flatMap((it) => it.machineNumbers || [])
  );
  const depositTransactions = raw.deposit_transactions || [];
  const deposits = depositTransactions.
  filter((t: any) => t.transaction_type === 'deposit').
  map(mapDepositTransaction);

  const fines = (raw.fines || []).map(mapRentalFine);

  const depositMethods = new Set(
    deposits
      .map((d: any) => d.paymentMethod || d.payment_method)
      .filter(Boolean)
  );

  let billPaymentMethod: Bill['paymentMethod'] = raw.payment_method as Bill['paymentMethod'];
  if (raw.payment_method === 'mixed' || depositMethods.size > 1) {
    billPaymentMethod = 'mixed';
  } else if (!billPaymentMethod && depositMethods.size === 1) {
    billPaymentMethod = Array.from(depositMethods)[0] as Bill['paymentMethod'];
  }
  if (!billPaymentMethod) {
    billPaymentMethod = 'cash';
  }

  const totalDeposit = parseFloat(raw.total_deposit ?? 0);
  const totalRentalFee = parseFloat(raw.total_rental_fee ?? 0);
  // The API returns the discount as an amount — convert it to a percentage.
  const discountAmount = parseFloat(raw.discount ?? 0) || 0;
  const subtotal = totalRentalFee + discountAmount;
  const discount = toDiscountPercent(discountAmount, subtotal);

  const customer: Customer = {
    name: raw.customer_name || '',
    phone: raw.customer_mobile || '',
    address: raw.customer_address || ''
  };

  const totalItems = items.length;
  const returnedItems = items.filter((i) => i.status === 'returned').length;

  const isCancelled =
    Boolean(options?.forceCancelled) ||
    Boolean(raw.is_cancelled) ||
    Boolean(raw.cancelled) ||
    ['cancelled', 'canceled'].includes(String(raw.status || '').toLowerCase());

  let rentalStatus: Bill['rentalStatus'] = isCancelled
    ? 'cancelled'
    : mapApiStatus(raw.status || '');
  if (rentalStatus !== 'closed' && rentalStatus !== 'cancelled') {
    const allReturned = totalItems > 0 && returnedItems === totalItems;
    if (allReturned || returnedItems > 0) {
      rentalStatus = 'partially_closed';
    } else {
      rentalStatus = 'open';
    }
  }

  return {
    id: raw.bill_number || String(raw.id),
    apiId: raw.id || undefined,
    date: raw.created_at ? new Date(raw.created_at).toLocaleDateString() : '',
    dueDate: '',
    customer,
    items,
    subtotal,
    discount,
    discountAmount,
    tax: 0,
    total: totalRentalFee,
    type: 'invoice',
    paymentMethod: billPaymentMethod,
    deposit: totalDeposit,
    depositHistory: deposits,
    fines,
    customerPhotoUrl: getPhotoUrl(raw.customer_photo),
    customerNic: raw.customer_nic || undefined,
    nicTaken: raw.nic_taken || false,
    isPassportTaken: raw.is_passport_taken || false,
    isDrivingLicenceTaken: raw.is_driving_licence_taken || false,
    rentalStatus,
    apiStatus: isCancelled ? 'cancelled' : (raw.status as ApiRentalStatus | undefined),
    isCancelled,
    machineNumber: billMachines.machineNumber,
    machineNumbers: billMachines.machineNumbers
  };
}

function buildRentalsUrl(
  currentPage: number,
  pageSize: number,
  debouncedSearch?: string,
  status?: 'all' | ApiRentalStatus
): { url: string; isCancelledQuery: boolean } {
  const params = new URLSearchParams();

  params.append('page', currentPage.toString());
  params.append('page_size', pageSize.toString());

  if (debouncedSearch && debouncedSearch.trim()) {
    params.append('search', debouncedSearch.trim());
  }

  if (status && status !== 'all') {
    params.append('status', status);
  }

  return {
    url: `${API_URL}rentals/?${params.toString()}`,
    isCancelledQuery: status === 'cancelled'
  };
}

export function useRentals(options?: UseRentalsOptions): UseRentalsReturn {
  const [rentals, setRentals] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(options?.page || 1);
  const [totalPages, setTotalPages] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrevious, setHasPrevious] = useState(false);
  const [stats, setStats] = useState<RentalStats>({});

  const search = options?.search;
  const status = options?.status;
  const enabled = options?.enabled !== false;
  const pageSize = options?.pageSize || 20;
  const [debouncedSearch, setDebouncedSearch] = useState(search);

  const abortRef = useRef<AbortController | null>(null);
  const refreshCountRef = useRef(0);

  const beginRefresh = useCallback(() => {
    refreshCountRef.current += 1;
    setRefreshing(true);
  }, []);

  const endRefresh = useCallback(() => {
    refreshCountRef.current = Math.max(0, refreshCountRef.current - 1);
    if (refreshCountRef.current === 0) setRefreshing(false);
  }, []);

  // Faster debounce — 200ms feels nearly instant while still batching keystrokes
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchRentals = useCallback(async (opts?: {quiet?: boolean;}) => {
    if (!enabled) return;

    // A quiet refresh keeps the list exactly as the user sees it — no spinner,
    // no reordering, no rows appearing or disappearing. Only the data of the
    // bills already on screen is updated.
    const quiet = opts?.quiet === true;

    const { url: baseUrl, isCancelledQuery } = buildRentalsUrl(
      currentPage,
      pageSize,
      debouncedSearch,
      status
    );

    const cacheKey = `rentals:v2:${baseUrl}`;

    // Stale-while-revalidate — show cached instantly
    let cached: {
      rentals: Bill[];
      totalCount: number;
      totalPages: number;
      hasNext: boolean;
      hasPrevious: boolean;
      stats: any;
    } | null = null;

    if (quiet) {
      beginRefresh();
    } else {
      cached = getCached<{rentals: Bill[];totalCount: number;totalPages: number;hasNext: boolean;hasPrevious: boolean;stats: any;}>(
        cacheKey,
        5 * 60_000
      );
      if (cached) {
        setRentals(cached.rentals);
        setTotalCount(cached.totalCount);
        setTotalPages(cached.totalPages);
        setHasNext(cached.hasNext);
        setHasPrevious(cached.hasPrevious);
        if (cached.stats) {
          if (isCancelledQuery) {
            setStats((prev) => ({ ...prev, ...cached!.stats }));
          } else {
            setStats(cached.stats);
          }
        }
        setLoading(false);
        // If fresh, skip network entirely (60s window)
        if (isFresh(cacheKey, 60_000)) return;
      } else {
        setLoading(true);
      }
    }

    // Cancel in-flight request
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    try {
      const headers = {
        ...getAuthHeaders(),
        'Content-Type': 'application/json'
      };
      const res = await fetch(baseUrl, { headers, signal: controller.signal });
      if (!res.ok) throw new Error(`Failed to fetch rentals (${res.status})`);

      type RentalsApiPayload = PaginatedResponse<any> & {
        total_bill_count?: number;
        total_open_bills_count?: number;
        total_returned_bills_count?: number;
        total_overdue_bills_count?: number;
        total_closed_bills_count?: number;
        total_unpaid_bills_count?: number;
        total_cancelled_bills_count?: number;
        total_canceled_bills_count?: number;
      };

      const data: RentalsApiPayload | any[] | any = await res.json();

      let allResults: any[] = [];
      let count = 0;
      let next = false;
      let prev = false;
      let pages = 1;

      if (Array.isArray(data)) {
        count = data.length;
        pages = Math.max(1, Math.ceil(count / pageSize));
        const safePage = Math.min(currentPage, pages);
        allResults = data.slice((safePage - 1) * pageSize, safePage * pageSize);
        next = safePage < pages;
        prev = safePage > 1;
      } else if (data && Array.isArray(data.results)) {
        allResults = data.results;
        count = data.count ?? allResults.length;
        next = Boolean(data.next);
        prev = Boolean(data.previous);
        pages = Math.max(1, Math.ceil(count / pageSize));
      } else if (
        data &&
        typeof data === 'object' &&
        (data.bill_number || data.items || data.id)
      ) {
        allResults = [data];
        count = 1;
        pages = 1;
        next = false;
        prev = false;
      }

      const rawObj =
        data && !Array.isArray(data) && typeof data === 'object'
          ? (data as RentalsApiPayload)
          : undefined;
      const explicitCancelledCount =
        rawObj?.total_cancelled_bills_count ?? rawObj?.total_canceled_bills_count;

      const mapped = allResults.map((raw) =>
        mapApiRental(raw, { forceCancelled: isCancelledQuery })
      );
      if (quiet) {
        // Patch data in place; never change which rows are shown or their order.
        const byId = new Map(mapped.map((b) => [b.id, b]));
        setRentals((current) => current.map((b) => byId.get(b.id) ?? b));
      } else {
        setRentals(mapped);
      }
      setTotalCount(count);
      setTotalPages(pages);
      setHasNext(next);
      setHasPrevious(prev);

      let statsForCache: RentalStats;
      if (isCancelledQuery) {
        const cancelledStatsUpdate: RentalStats = {};
        if (rawObj?.total_bill_count != null) cancelledStatsUpdate.total = rawObj.total_bill_count;
        if (rawObj?.total_open_bills_count != null) cancelledStatsUpdate.open = rawObj.total_open_bills_count;
        if (rawObj?.total_returned_bills_count != null) cancelledStatsUpdate.returned = rawObj.total_returned_bills_count;
        if (rawObj?.total_overdue_bills_count != null) cancelledStatsUpdate.overdue = rawObj.total_overdue_bills_count;
        if (rawObj?.total_closed_bills_count != null) cancelledStatsUpdate.closed = rawObj.total_closed_bills_count;
        if (rawObj?.total_unpaid_bills_count != null) cancelledStatsUpdate.unpaid = rawObj.total_unpaid_bills_count;
        const resolvedCancelled =
          explicitCancelledCount ?? (!debouncedSearch?.trim() ? count : undefined);
        if (resolvedCancelled != null) cancelledStatsUpdate.cancelled = resolvedCancelled;

        statsForCache = cancelledStatsUpdate;
        setStats((prevStats) => ({ ...prevStats, ...cancelledStatsUpdate }));
      } else {
        const apiStats: RentalStats = {
          total: rawObj?.total_bill_count ?? count,
          open: rawObj?.total_open_bills_count,
          returned: rawObj?.total_returned_bills_count,
          overdue: rawObj?.total_overdue_bills_count,
          closed: rawObj?.total_closed_bills_count,
          unpaid: rawObj?.total_unpaid_bills_count,
          cancelled: explicitCancelledCount
        };
        statsForCache = apiStats;
        setStats(apiStats);
      }

      setCache(cacheKey, {
        rentals: mapped,
        totalCount: count,
        totalPages: pages,
        hasNext: next,
        hasPrevious: prev,
        stats: statsForCache
      });
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      if (!cached && !quiet) {
        setError(err.message || 'Failed to load rentals');
      }
      console.error('Rentals fetch error:', err);
    } finally {
      if (quiet) endRefresh();
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [
  debouncedSearch,
  enabled,
  currentPage,
  pageSize,
  status,
  beginRefresh,
  endRefresh]
  );

  // Pull one bill's latest data and swap it into the list where it already
  // sits. Used after an edit so nothing else on screen moves.
  const refreshRental = useCallback(
    async (apiId?: number | null): Promise<Bill | null> => {
      if (!apiId) return null;
      try {
        const res = await fetch(`${API_URL}rentals/${apiId}/`, {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json'
          }
        });
        if (!res.ok) throw new Error(`Failed to refresh bill (${res.status})`);
        const mapped = mapApiRental(await res.json());
        setRentals((prev) => {
          const oldBill = prev.find((b) => b.apiId === apiId || b.id === mapped.id);
          const next = prev.map((b) => b.apiId === apiId || b.id === mapped.id ? mapped : b);

          if (oldBill && oldBill.rentalStatus !== mapped.rentalStatus) {
            setStats((prevStats) => {
              const updatedStats = { ...prevStats };
              if (oldBill.rentalStatus === 'open' && updatedStats.open != null) {
                updatedStats.open = Math.max(0, updatedStats.open - 1);
              }
              if (mapped.rentalStatus === 'closed') {
                updatedStats.closed = (updatedStats.closed != null ? updatedStats.closed : 0) + 1;
              } else if (mapped.rentalStatus === 'partially_closed') {
                updatedStats.returned = (updatedStats.returned != null ? updatedStats.returned : 0) + 1;
              } else if (mapped.rentalStatus === 'cancelled') {
                updatedStats.cancelled = (updatedStats.cancelled != null ? updatedStats.cancelled : 0) + 1;
              }
              return updatedStats;
            });
          }

          const { url: baseUrl } = buildRentalsUrl(
            currentPage,
            pageSize,
            debouncedSearch,
            status
          );
          const cacheKey = `rentals:v2:${baseUrl}`;
          const cached = getCached<any>(cacheKey);
          if (cached) {
            setCache(cacheKey, {
              ...cached,
              rentals: next
            });
          }

          return next;
        });
        return mapped;
      } catch (err) {
        console.error('Rental refresh error:', err);
        return null;
      }
    },
    [currentPage, pageSize, debouncedSearch, status]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, status]);

  useEffect(() => {
    if (options?.page != null) setCurrentPage(options.page);
  }, [options?.page]);

  useEffect(() => {
    if (enabled) {
      fetchRentals();
    }
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [fetchRentals, enabled]);

  return {
    rentals,
    loading,
    refreshing,
    error,
    totalCount,
    currentPage,
    totalPages,
    hasNext,
    hasPrevious,
    stats,
    refetch: fetchRentals,
    refreshRental,
    setPage: setCurrentPage
  };
}