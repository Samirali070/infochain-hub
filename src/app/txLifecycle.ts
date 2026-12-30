/** A confirmed transaction receipt is not a GMX keeper fill. */
const hashPattern=/^0x[0-9a-f]{64}$/i;
type Receipt={status?:number|null;hash?:string};
type WaitError={code?:string;reason?:string;cancelled?:boolean;receipt?:Receipt;replacement?:{hash?:string}};
export function receiptOutcome(hash:string,receipt?:Receipt|null,error?:unknown){
  const e=error as WaitError|undefined;
  if(e?.code==="TRANSACTION_REPLACED"){
    const replacement=e.replacement?.hash;
    const valid=typeof replacement==="string"&&hashPattern.test(replacement);
    if(e.reason==="repriced"&&e.cancelled===false&&valid){
      if(e.receipt?.status===1)return {hash:replacement,receiptConfirmed:true};
      if(e.receipt?.status===0)throw Error("Repriced transaction reverted: "+replacement);
      return {hash:replacement,receiptConfirmed:false};
    }
    throw Error("Transaction cancelled or replaced; order execution not verified. Check "+hash+(valid?" and "+replacement:"")+" before retrying.");
  }
  if(receipt?.status===0||e?.receipt?.status===0)throw Error("Transaction reverted: "+hash);
  return {hash,receiptConfirmed:receipt?.status===1};
}
