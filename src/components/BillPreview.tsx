import { useCallback, useEffect, useRef, useState } from 'react';
import { Bill } from '../types';
import { Printer, ArrowLeft, CheckCircle, Wrench } from 'lucide-react';
import { formatPercent, formatPrice, formatQuantity } from '../utils/format';
import { useRentalConditions } from '../hooks/useRentalConditions';
import { applyPrintPageMode, triggerSilentPrint } from '../utils/print';
import { usePrintSettings } from '../utils/printSettings';
import { PrintErrorModal } from './PrintErrorModal';
import { SystemSettingsModal } from './SystemSettingsModal';
import { API_URL } from '../utils/config';
import { getAuthHeaders } from '../utils/auth';
import { mapApiRental } from '../hooks/useRentals';
const LOGO_URL = "./WhatsApp_Image_2025-12-13_at_2.34.53_PM.jpg";

interface BillPreviewProps {
  bill: Bill;
  onBack: () => void;
  onNewOrder: () => void;
  autoPrint?: boolean;
  onAutoPrintDone?: () => void;
}
export function BillPreview({
  bill,
  onBack,
  onNewOrder,
  autoPrint,
  onAutoPrintDone
}: BillPreviewProps) {
  const [printError, setPrintError] = useState<string | null>(null);
  const [isSystemSettingsOpen, setIsSystemSettingsOpen] = useState(false);
  const [activeBill, setActiveBill] = useState<Bill>(bill);
  const autoPrintedBillIdRef = useRef<string | null>(null);
  const onAutoPrintDoneRef = useRef(onAutoPrintDone);
  onAutoPrintDoneRef.current = onAutoPrintDone;

  const { settings } = usePrintSettings();

  useEffect(() => {
    setActiveBill(bill);
  }, [bill]);

  const isRental =
    activeBill.items.some((item) => item.type === 'rent') ||
    Boolean(activeBill.rentalStatus) ||
    Boolean(activeBill.apiStatus);

  useEffect(() => {
    if (!isRental || !bill.apiId || autoPrint) return;
    const controller = new AbortController();
    fetch(`${API_URL}rentals/${bill.apiId}/`, {
      headers: {
        ...getAuthHeaders(),
        'Content-Type': 'application/json'
      },
      signal: controller.signal
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        setActiveBill(mapApiRental(data));
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.error('Failed to fetch single rental bill:', err);
        }
      });
    return () => controller.abort();
  }, [isRental, bill.apiId, autoPrint]);

  const useThermal = !isRental && settings.useThermalForSale;

  const handlePrint = useCallback(async () => {
    setPrintError(null);
    const result = await triggerSilentPrint({
      billType: isRental ? 'rental' : 'sale',
      bill: activeBill
    });
    if (!result.success) {
      setPrintError(
        result.error ||
          'Failed to print the bill. Please check your printer connection.'
      );
    }
  }, [isRental, activeBill]);

  useEffect(() => {
    applyPrintPageMode(useThermal ? 'thermal-80mm' : 'a4');
    return () => {
      applyPrintPageMode('a4');
    };
  }, [useThermal]);

  useEffect(() => {
    if (autoPrint && autoPrintedBillIdRef.current !== activeBill.id) {
      const printTimer = setTimeout(() => {
        autoPrintedBillIdRef.current = activeBill.id;
        onAutoPrintDoneRef.current?.();
        handlePrint();
      }, 500);
      return () => clearTimeout(printTimer);
    }
  }, [autoPrint, activeBill.id, handlePrint]);
  return (
    <div className="min-h-screen bg-gray-100 py-8 print:py-0 print:bg-white px-4 sm:px-6 lg:px-8 print:px-0">
      <div className="max-w-[8.5in] mx-auto mb-6 flex flex-wrap justify-between items-center gap-3 no-print">
        <button
          onClick={onBack}
          className="flex items-center text-gray-600 hover:text-[#1a1a2e] transition-colors font-medium">
          
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back
        </button>
        <div className="flex flex-wrap items-center gap-3">
          {!isRental && (
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white border border-gray-200 text-gray-600">
              {useThermal ? '80mm Thermal' : 'A4 Format'}
            </span>
          )}
          <button
            type="button"
            onClick={() => setIsSystemSettingsOpen(true)}
            className="flex items-center px-3 py-2 bg-white border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 font-medium shadow-sm transition-colors"
            title="System Settings"
            aria-label="System Settings">
            
            <Wrench className="w-4 h-4 mr-2 text-[#1a1a2e]" />
            System Settings
          </button>
          <button
            onClick={onNewOrder}
            className="flex items-center px-4 py-2 bg-white border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 font-medium shadow-sm transition-colors">
            
            <CheckCircle className="w-4 h-4 mr-2 text-green-500" />
            New Order
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center px-4 py-2 bg-[#1a1a2e] text-white rounded-lg hover:bg-[#2d4059] font-medium shadow-sm transition-colors">
            
            <Printer className="w-4 h-4 mr-2" />
            {useThermal ? 'Print Receipt' : 'Print Invoice'}
          </button>
        </div>
      </div>

      <div
        id="print-area"
        className={
          useThermal
            ? 'w-[80mm] max-w-[80mm] mx-auto bg-white shadow-lg no-print-shadow relative thermal-80mm-print'
            : 'max-w-[8.5in] mx-auto bg-white shadow-lg no-print-shadow min-h-[11in] print:min-h-0 print:h-auto relative'
        }>
        
        {isRental ? (
          <RentalBillTemplate bill={activeBill} />
        ) : useThermal ? (
          <ThermalSaleBillTemplate bill={activeBill} />
        ) : (
          <SaleBillTemplate bill={activeBill} />
        )}
      </div>

      <PrintErrorModal
        error={printError}
        onClose={() => setPrintError(null)}
        onRetry={handlePrint}
      />

      <SystemSettingsModal
        isOpen={isSystemSettingsOpen}
        onClose={() => setIsSystemSettingsOpen(false)}
      />
    </div>);

}
export function RentalBillTemplate({ bill }: {bill: Bill;}) {
  const { conditions } = useRentalConditions();
  const subtotal = bill.subtotal;
  const discountPercent = bill.discount;
  const discountAmount = bill.discountAmount;
  const total = bill.total;
  const deposit = bill.deposit || 0;
  // Include fines in refund/owing calculation
  const finesList = Array.isArray(bill.fines) ? bill.fines : [];
  const totalFines = finesList.reduce((s, f) => s + Number(f.fine), 0);
  const netOwed = total + totalFines;
  const refund = deposit > netOwed ? deposit - netOwed : 0;
  const owing = deposit < netOwed ? netOwed - deposit : 0;
  const isOpen = bill.rentalStatus !== 'closed';
  const isCancelled =
    Boolean(bill.isCancelled) ||
    bill.rentalStatus === 'cancelled' ||
    bill.apiStatus === 'cancelled';
  const hasDiscount = discountAmount > 0;
  const hasFines = finesList.length > 0;
  const printedTime = new Date().toLocaleString('en-GB');
  // Map the API/saved payment method to a readable label
  const paymentLabel =
  bill.paymentMethod === 'card' ?
  'CARD' :
  bill.paymentMethod === 'transfer' ||
  bill.paymentMethod === 'bank_transfer' ?
  'BANK TRANSFER' :
  bill.paymentMethod === 'mixed' ?
  'MIXED' :
  'CASH';
  // Helper to split a number into rupees and cents
  const splitPrice = (amount: number) => {
    const abs = Math.abs(amount);
    const rupees = Math.floor(abs);
    const cents = Math.round((abs - rupees) * 100);
    return {
      rupees: rupees.toLocaleString(),
      cents: cents.toString().padStart(2, '0')
    };
  };
  return (
    <div className="p-6 text-black font-sans text-sm h-full flex flex-col relative">
      {isCancelled && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none z-10"
          aria-hidden="true">
          <div className="border-[6px] border-red-600 text-red-600 rounded-2xl px-10 py-4 -rotate-[18deg] text-center opacity-60">
            <p className="text-5xl font-extrabold uppercase tracking-[0.2em] leading-none">
              CANCELLED
            </p>
          </div>
        </div>
      )}
      {/* Header Section */}
      <div className="flex justify-between items-start mb-4">
        {/* Top Left: Customer Details */}
        <div className="text-xs space-y-1 leading-relaxed w-1/3">
          <p>
            <span className="inline-block w-24">Bill No:</span>
            <span className="font-bold">{bill.id}</span>
          </p>
          <p>
            <span className="inline-block w-24">Name:</span>
            <span className="font-bold">{bill.customer.name}</span>
          </p>
          <p>
            <span className="inline-block w-24">NIC No:</span>
            <span className="font-bold">{bill.customerNic || '-'}</span>
          </p>
          <p>
            <span className="inline-block w-24">Taken ID:</span>
            <span className="font-bold">
              {bill.nicTaken ?
              'NIC' :
              bill.isPassportTaken ?
              'Passport' :
              bill.isDrivingLicenceTaken ?
              'Driving Licence' :
              'None'}
            </span>
          </p>
          <p>
            <span className="inline-block w-24">Mobile No:</span>
            <span className="font-bold">{bill.customer.phone}</span>
          </p>
          <p>
            <span className="inline-block w-24">Payment:</span>
            <span className="font-bold">{paymentLabel}</span>
          </p>
          <p>
            <span className="inline-block w-24">Date & Time:</span>
            <span className="font-bold">{printedTime}</span>
          </p>
          <p className="flex">
            <span className="inline-block w-24">Address:</span>
            <span
              className={`font-bold ${
              bill.customer.address && bill.customer.address.length > 25 ?
              'max-w-[12rem] whitespace-normal' :
              'whitespace-nowrap'}`
              }>
              
              {bill.customer.address?.trim() ? bill.customer.address : '-'}
            </span>
          </p>
        </div>

        {/* Top Middle: Logo */}
        <div className="w-1/3 flex flex-col items-center justify-start">
          <img src={LOGO_URL} alt="Logo" className="h-16 w-auto mb-2" />
          <div className="mt-2 font-bold text-sm py-1 inline-block px-4 uppercase text-center font-['UN-Sandhyane']">
            උපකරණ නිකුත් කිරීමේ කුවිතාන්සිය
          </div>
        </div>

        {/* Top Right: Company Details */}
        <div className="w-1/3 text-right">
          <h1 className="text-xl font-bold uppercase tracking-wide text-black mb-1">
            Universal Tool Depot
          </h1>
          <p className="text-xs text-black font-bold space-y-0.5">
            No. 200 Old Kottawa Road,
            <br />
            Navinna, Maharagama <br />
            Tel: 011 4294 939 <br />
            Mobile: 077 917 7134 <br />
            E-mail: universaltooldepot@gmail.com <br />
            <span className="text-xs block mt-1 font-['UN-Sandhyane'] font-bold">
              නො. 200, පරණ කොට්ටාව පාර, නාවින්න, මහරගම
            </span>
          </p>
        </div>
      </div>

      {/* Conditions */}
      <div className="mb-3 border-t border-dashed border-gray-400 pt-2">
        <h3 className="font-bold text-sm mb-1 underline font-['UN-Sandhyane']">
          පහත සඳහන් කොන්දේසි වලට එකඟ නම් පමණක් උපකරණ ලබාගන්න
        </h3>
        {conditions.length > 0 ?
        <ol className="list-decimal list-inside text-[10px] space-y-0.5 text-black font-['UN-Sandhyane'] font-bold">
            {conditions.map((c) =>
          <li key={c.id}>{c.text}</li>
          )}
          </ol> :

        <p className="text-[10px] text-gray-400 italic">
            Loading conditions...
          </p>
        }
      </div>

      {/* Items Table + Fines Table (joined) */}
      <div className="mb-12">
        <table className="w-full border-collapse border border-black text-xs">
          <thead>
            <tr className="bg-gray-50">
              <th className="border border-black px-2 py-1 text-left font-bold font-['UN-Sandhyane']">
                ලබාගත් උපකරණය
              </th>
              <th className="border border-black px-2 py-1 text-right font-bold font-['UN-Sandhyane']">
                එකක මිල
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold font-['UN-Sandhyane']">
                ඒකක ප්‍රමාණය
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold font-['UN-Sandhyane']">
                ලබාගත් දිනය
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold font-['UN-Sandhyane']">
                ආපසු ලබාදුන් දිනය
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold font-['UN-Sandhyane']">
                තබාගත් දින ගණන
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold font-['UN-Sandhyane']">
                ලබාදුන් වේලාව
              </th>
              <th className="border border-black px-2 py-1 text-right font-bold font-['UN-Sandhyane']">
                මුදල
              </th>
            </tr>
          </thead>
          <tbody>
            {bill.items.map((item, index) => {
              const unitPrice =
              item.type === 'rent' ?
              item.product.rentPricePerDay || 0 :
              item.product.salePrice;
              const days = item.rentalDays || 1;
              const lineTotal =
              item.rentalFee !== undefined ?
              item.rentalFee :
              unitPrice * item.quantity * days;
              const { rupees, cents } = splitPrice(lineTotal);
              const itemMachineNumber =
                item.machineNumber ||
                (item.machineNumbers && item.machineNumbers.length > 0
                  ? item.machineNumbers.join(', ')
                  : null);
              return (
                <tr
                  key={index}
                  className={item.status === 'returned' ? 'bg-black-800' : ''}>
                  
                  <td className="border border-black px-2 py-1 font-bold text-black">
                    {item.product.name}
                    {item.status === 'returned' &&
                    <span className="ml-2 text-[10px] text-black-800" style={{ fontWeight: "800" }}>
                        (RETURNED)
                      </span>
                    }
                    {itemMachineNumber && (
                      <div className="text-[10px] font-mono font-semibold text-black mt-0.5">
                        Machine No: {itemMachineNumber}
                      </div>
                    )}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-bold">
                    {formatPrice(unitPrice).replace('Rs. ', '')}
                  </td>
                  <td className="border border-black px-2 py-1 text-center font-bold">
                    {formatQuantity(item.quantity, item.product.unit)}
                  </td>
                  <td className="border border-black px-2 py-1 text-center text-[10px]">
                    {item.borrowedDate || bill.date}
                  </td>
                  <td className="border border-black px-2 py-1 text-center text-[10px]">
                    {item.status === 'returned' ? item.actualReturnDate : ''}
                  </td>
                  <td className="border border-black px-2 py-1 text-center font-bold">
                    {item.status === 'returned' ? days : ''}
                  </td>
                  <td className="border border-black px-2 py-1 text-center text-[10px]">
                    {item.status === 'returned' && item.actualReturnTime ?
                    item.actualReturnTime.slice(0, 5) :
                    ''}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-bold">
                    {rupees}.{cents}
                  </td>
                </tr>);

            })}

            {/* Totals section — joined to table */}
            {hasDiscount &&
            <>
                <tr>
                  <td
                  colSpan={7}
                  className="border border-black px-2 py-1 text-right font-bold text-xs font-['UN-Sandhyane']">
                  
                    එකතුව
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-bold text-xs">
                    {splitPrice(subtotal).rupees}.{splitPrice(subtotal).cents}
                  </td>
                </tr>
                <tr>
                  <td
                  colSpan={7}
                  className="border border-black px-2 py-1 text-right text-xs">
                  
                    <span className="font-['UN-Sandhyane'] font-bold">
                      වට්ටම
                    </span>{' '}
                    ({formatPercent(discountPercent)}%)
                  </td>
                  <td className="border border-black px-2 py-1 text-right text-xs">
                    -{formatPrice(discountAmount).replace('Rs. ', '')}
                  </td>
                </tr>
              </>
            }
            <tr className="bg-gray-50">
              <td
                colSpan={7}
                className="border border-black px-2 py-1 text-right font-bold text-xs font-['UN-Sandhyane']">
                
                කුලී එකතුව
              </td>
              <td className="border border-black px-2 py-1 text-right font-bold text-xs">
                {splitPrice(total).rupees}.{splitPrice(total).cents}
              </td>
            </tr>

            <tr className="bg-gray-50">
              <td
                colSpan={7}
                className="border border-black px-2 py-1 text-right font-bold text-xs font-['UN-Sandhyane']">
                
                ඇප තැම්පතු මුදල
              </td>
              <td className="border border-black px-2 py-1 text-right font-bold text-xs">
                {splitPrice(deposit).rupees}.{splitPrice(deposit).cents}
              </td>
            </tr>

            {hasFines &&
            <tr className="bg-gray-50">
                <td
                colSpan={7}
                className="border border-black px-2 py-1 text-right font-bold text-xs font-['UN-Sandhyane']">
                
                  දඩ මුදල
                </td>
                <td className="border border-black px-2 py-1 text-right font-bold text-xs">
                  {splitPrice(totalFines).rupees}.{splitPrice(totalFines).cents}
                </td>
              </tr>
            }

            <tr className="bg-gray-50">
              <td
                colSpan={7}
                className="border border-black px-2 py-1 text-right font-bold text-xs font-['UN-Sandhyane']">
                
                මුළු එකතුව
              </td>
              <td className="border border-black px-2 py-1 text-right font-bold text-xs">
                {splitPrice(netOwed).rupees}.{splitPrice(netOwed).cents}
              </td>
            </tr>

            {(() => {
              const allReturned =
              bill.items.length > 0 &&
              bill.items.every((i) => i.status === 'returned');
              if (refund > 0) {
                if (allReturned) {
                  return (
                    <tr>
                      <td
                        colSpan={7}
                        className="border border-black px-2 py-1 text-right font-bold text-xs font-['UN-Sandhyane']">
                        
                        ඉතිරිය
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-bold text-xs">
                        {splitPrice(refund).rupees}.{splitPrice(refund).cents}
                      </td>
                    </tr>);

                }
                return null;
              } else if (owing > 0) {
                return (
                  <tr>
                    <td
                      colSpan={7}
                      className="border border-black px-2 py-1 text-right font-bold text-xs font-['UN-Sandhyane']">
                      
                      ගෙවිය යුතු මුදල
                    </td>
                    <td className="border border-black px-2 py-1 text-right font-bold text-xs">
                      {splitPrice(owing).rupees}.{splitPrice(owing).cents}
                    </td>
                  </tr>);

              } else {
                if (allReturned) {
                  return (
                    <tr>
                      <td
                        colSpan={7}
                        className="border border-black px-2 py-1 text-right font-bold text-xs font-['UN-Sandhyane']">
                        
                        ශේෂය
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-bold text-xs">
                        0.00
                      </td>
                    </tr>);

                }
                return null;
              }
            })()}
          </tbody>
        </table>
      </div>

      {/* Signatures & Stamp */}
      <div className="mt-auto">
        <div className="flex justify-between items-end mb-4">
          <div className="text-center">
            <div className="border-t border-black w-40 mb-1"></div>
            <p className="text-xs font-['UN-Sandhyane'] font-bold">
              පාරිභෝගික අත්සන
            </p>
          </div>
          <div className="text-center">
            <div className="border-t border-black w-40 mb-1"></div>
            <p className="text-xs font-['UN-Sandhyane'] font-bold">
              ආයතන නිළධාරී
            </p>
          </div>
        </div>
        {bill.rentalStatus === 'closed' &&
        <div className="text-center mt-6">
            <p className="text-xs mb-2 font-['UN-Sandhyane'] font-bold">
              සියලුම භාණ්ඩ ආපසු ගෙන්වා ඇත.
            </p>
            <div className="inline-block border-2 border-black text-black font-bold text-2xl px-6 py-2 rounded-lg transform -rotate-2 font-['UN-Sandhyane']">
              ගෙවා ඇත
            </div>
          </div>
        }
      </div>
    </div>);

}
export function SaleBillTemplate({ bill }: {bill: Bill;}) {
  const paymentLabel =
  bill.paymentMethod === 'card' ?
  'Card' :
  bill.paymentMethod === 'bank_transfer' || bill.paymentMethod === 'transfer' ?
  'Bank Transfer' :
  bill.paymentMethod === 'mixed' ?
  'Mixed' :
  'Cash';
  // Return state is derived from how much of each line item came back
  const totalQty = bill.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const returnedQty = bill.items.reduce(
    (sum, item) => sum + Number(item.returnedQuantity || 0),
    0
  );
  const isFullyReturned = totalQty > 0 && returnedQty >= totalQty;
  return (
    <div className="p-6 sm:p-8">
      {/* Returned seal — diagonal stamp across the invoice */}
      {returnedQty > 0 &&
      <div
        className="absolute inset-0 flex items-center justify-center pointer-events-none"
        aria-hidden="true">
        
          <div
          className={`border-[6px] rounded-2xl px-10 py-4 -rotate-[18deg] text-center opacity-60 ${
          isFullyReturned ?
          'border-red-600 text-red-600' :
          'border-orange-500 text-orange-500'}`
          }>
          
            <p className="text-5xl font-extrabold uppercase tracking-[0.2em] leading-none">
              {isFullyReturned ? 'Returned' : 'Part Returned'}
            </p>
            <p className="text-xs font-bold uppercase tracking-[0.3em] mt-2">
              {returnedQty} of {totalQty} items
            </p>
          </div>
        </div>
      }

      {/* Header */}
      <div className="flex justify-between items-start mb-6 pb-6 border-b-2 border-gray-100">
        <div>
          <div className="flex items-center gap-3 mb-4">
            <img
              src={LOGO_URL}
              alt="Universal Tools"
              className="h-12 w-auto object-contain" />
            
          </div>
          <address className="not-italic text-sm text-gray-600 space-y-1 print-black-text">
            <p>No. 200 Old Kottawa Road, Navinna, Maharagama</p>
            <p>Tel: 011 4294 939 | Mobile: 077 917 7134</p>
            <p>universaltooldepot@gmail.com</p>
          </address>
        </div>
        <div className="text-right">
          <h2 className="text-4xl font-bold text-gray-200 mb-4 print-black-text">
            INVOICE
          </h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between gap-8">
              <span className="text-gray-500 font-medium print-black-text">
                Invoice #:
              </span>
              <span className="font-mono font-bold text-[#1a1a2e] print-black-text">
                {bill.id}
              </span>
            </div>
            <div className="flex justify-between gap-8">
              <span className="text-gray-500 font-medium print-black-text">
                Date:
              </span>
              <span className="font-medium text-[#1a1a2e] print-black-text">
                {bill.date}
              </span>
            </div>
            <div className="flex justify-between gap-8">
              <span className="text-gray-500 font-medium print-black-text">
                Payment:
              </span>
              <span className="font-bold text-[#1a1a2e] print-black-text">
                {paymentLabel}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Items Table */}
      <table className="w-full mb-8">
        <thead>
          <tr className="border-b-2 border-gray-100">
            <th className="text-left py-3 text-xs font-bold text-gray-500 uppercase tracking-wider print-black-text">
              Item Description
            </th>
            <th className="text-center py-3 text-xs font-bold text-gray-500 uppercase tracking-wider print-black-text">
              Qty
            </th>
            <th className="text-right py-3 text-xs font-bold text-gray-500 uppercase tracking-wider print-black-text">
              Unit Price
            </th>
            <th className="text-right py-3 text-xs font-bold text-gray-500 uppercase tracking-wider print-black-text">
              Total
            </th>
          </tr>
        </thead>
        <tbody className="text-sm">
          {bill.items.map((item, index) => {
            const unitPrice = item.product.salePrice;
            const lineTotal = unitPrice * item.quantity;
            return (
              <tr key={index} className="border-b border-gray-50">
                <td className="py-4 pr-4">
                  <p className="font-bold text-[#1a1a2e] print-black-text">
                    {item.product.name}
                  </p>
                  <p className="text-xs text-gray-500 print-black-text">
                    {item.product.category}
                  </p>
                  {(item.returnedQuantity || 0) > 0 &&
                  <p className="text-xs font-bold text-red-600 mt-0.5 uppercase tracking-wide">
                      {item.returnedQuantity} returned
                    </p>
                  }
                </td>
                <td className="py-4 text-center font-medium text-gray-700 print-black-text">
                  {formatQuantity(item.quantity, item.product.unit)}
                </td>
                <td className="py-4 text-right text-gray-700 print-black-text">
                  {formatPrice(unitPrice)}
                </td>
                <td className="py-4 text-right font-bold text-[#1a1a2e] print-black-text">
                  {formatPrice(lineTotal)}
                </td>
              </tr>);

          })}
        </tbody>
      </table>

      {/* Totals */}
      <div className="flex justify-end mb-8">
        <div className="w-64 space-y-3">
          <div className="flex justify-between text-sm text-gray-600 print-black-text">
            <span>Subtotal</span>
            <span className="font-medium">{formatPrice(bill.subtotal)}</span>
          </div>
          {bill.discountAmount > 0 &&
          <div className="flex justify-between text-sm text-green-600 print-black-text">
              <span>Discount ({formatPercent(bill.discount)}%)</span>
              <span className="font-medium">
                -{formatPrice(bill.discountAmount)}
              </span>
            </div>
          }
          <div className="flex justify-between text-lg font-bold text-[#1a1a2e] border-t-2 border-gray-100 pt-3 print-black-text">
            <span>Total Due</span>
            <span>{formatPrice(bill.total)}</span>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="text-center border-t border-gray-100 pt-8">
        <p className="font-bold text-[#1a1a2e] mb-2 print-black-text">
          Thank you for your business!
        </p>
        {returnedQty > 0 &&
        <p
          className={`text-xs font-bold uppercase tracking-wider ${
          isFullyReturned ? 'text-red-600' : 'text-orange-600'}`
          }>
          
            {isFullyReturned ?
          'All items on this invoice have been returned.' :
          `${returnedQty} of ${totalQty} items on this invoice have been returned.`}
          </p>
        }
      </div>
    </div>);

}

export function ThermalSaleBillTemplate({ bill }: { bill: Bill }) {
  const paymentLabel =
    bill.paymentMethod === 'card'
      ? 'Card'
      : bill.paymentMethod === 'bank_transfer' || bill.paymentMethod === 'transfer'
      ? 'Bank Transfer'
      : bill.paymentMethod === 'mixed'
      ? 'Mixed'
      : 'Cash';

  const totalQty = bill.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const returnedQty = bill.items.reduce(
    (sum, item) => sum + Number(item.returnedQuantity || 0),
    0
  );
  const isFullyReturned = totalQty > 0 && returnedQty >= totalQty;
  const printedTime = new Date().toLocaleString('en-GB');

  return (
    <div className="w-full px-[4mm] py-3 text-black font-sans text-[13px] leading-snug bg-white">
      {/* Store Header */}
      <div className="text-center">
        <img
          src={LOGO_URL}
          alt="Universal Tools"
          className="h-12 w-auto mx-auto mb-1.5 object-contain"
        />
        <h1 className="text-base font-extrabold uppercase tracking-wide text-black">
          Universal Tool Depot
        </h1>
        <p className="text-[12px] font-semibold text-black leading-snug mt-0.5">
          No. 200 Old Kottawa Rd, Navinna, Maharagama
        </p>
        <p className="text-[12px] font-semibold text-black leading-snug">
          Tel: 011 4294 939 | Mob: 077 917 7134
        </p>
        <p className="text-[12px] font-semibold text-black leading-snug">
          universaltooldepot@gmail.com
        </p>
      </div>

      {/* Receipt Title */}
      <div className="border-t-2 border-b-2 border-dashed border-black py-1.5 my-2 text-center font-extrabold text-[13px] uppercase tracking-widest">
        SALES RECEIPT
      </div>

      {/* Return Banner */}
      {returnedQty > 0 && (
        <div className="border-2 border-black py-1 px-2 my-1.5 text-center font-extrabold uppercase text-[13px]">
          {isFullyReturned
            ? 'RETURNED'
            : `PART RETURNED (${returnedQty}/${totalQty})`}
        </div>
      )}

      {/* Bill Metadata */}
      <div className="space-y-1 text-[12px] mb-2 font-semibold">
        <div className="flex justify-between gap-2">
          <span>Invoice #:</span>
          <span className="font-bold text-right break-all">{bill.id}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Date:</span>
          <span className="font-bold text-right">{bill.date}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Payment:</span>
          <span className="font-bold text-right uppercase">{paymentLabel}</span>
        </div>
        {bill.customer?.name && (
          <div className="flex justify-between gap-2">
            <span>Customer:</span>
            <span className="font-bold text-right break-words max-w-[42mm]">
              {bill.customer.name}
            </span>
          </div>
        )}
      </div>

      {/* Items Header */}
      <div className="flex justify-between border-t-2 border-b-2 border-dashed border-black py-1.5 font-extrabold text-[12px] uppercase tracking-wider">
        <span>Item</span>
        <span>Amount</span>
      </div>

      {/* Items List */}
      <div>
        {bill.items.map((item, index) => {
          const unitPrice = item.product.salePrice;
          const lineTotal = unitPrice * item.quantity;
          return (
            <div
              key={index}
              className="py-1.5 border-b border-dashed border-black"
            >
              <p className="font-bold text-[13px] text-black break-words">
                {item.product.name}
              </p>
              <div className="flex justify-between items-baseline gap-2 text-[12px] font-semibold mt-0.5">
                <span className="text-black">
                  {formatQuantity(item.quantity, item.product.unit)} x{' '}
                  {formatPrice(unitPrice)}
                </span>
                <span className="font-bold text-[13px] whitespace-nowrap">
                  {formatPrice(lineTotal)}
                </span>
              </div>
              {(item.returnedQuantity || 0) > 0 && (
                <p className="text-[12px] font-bold uppercase mt-0.5">
                  Returned: {item.returnedQuantity}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Totals */}
      <div className="border-t-2 border-dashed border-black pt-2 mt-1 space-y-1 text-[13px]">
        <div className="flex justify-between font-semibold">
          <span>Subtotal</span>
          <span className="font-bold">{formatPrice(bill.subtotal)}</span>
        </div>
        {bill.discountAmount > 0 && (
          <div className="flex justify-between font-semibold">
            <span>Discount ({formatPercent(bill.discount)}%)</span>
            <span className="font-bold">
              -{formatPrice(bill.discountAmount)}
            </span>
          </div>
        )}
        <div className="flex justify-between items-center text-[15px] font-extrabold border-t-2 border-b-2 border-black py-1.5 my-1.5">
          <span>TOTAL</span>
          <span>{formatPrice(bill.total)}</span>
        </div>
      </div>

      {/* Footer */}
      <div className="text-center pt-2 pb-4 space-y-1">
        {returnedQty > 0 && (
          <p className="text-[12px] font-bold uppercase">
            {isFullyReturned
              ? 'All items on this invoice have been returned.'
              : `${returnedQty} of ${totalQty} items returned.`}
          </p>
        )}
        <p className="font-bold text-[13px]">Thank you for your business!</p>
        <p className="text-[11px] font-semibold text-black">Printed: {printedTime}</p>
      </div>
    </div>
  );
}