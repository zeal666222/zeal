-- Read-only operational evidence. Session IDs only, no customer or wallet IDs.
BEGIN READ ONLY;
SELECT s.id AS session_id,s.state,s.stop_reason,s.charged_minutes,s.settled_paise,
  count(m.minute) AS journal_minutes,coalesce(sum(m.charge_paise),0) AS journal_paise,
  count(m.minute) FILTER (WHERE debit.id IS NULL OR earning.id IS NULL
    OR debit."walletId" <> s.payer_wallet_id OR earning."walletId" <> s.consultant_wallet_id
    OR debit.type::text <> 'PAYMENT' OR earning.type::text <> 'COMMISSION'
    OR debit.amount::numeric <> -m.charge_paise::numeric/100
    OR earning.amount::numeric <> (m.charge_paise-m.fee_paise)::numeric/100
    OR m.charge_paise <> s.rate_paise OR m.fee_paise <> s.fee_paise OR m.minute > s.charged_minutes) AS inconsistent_minutes
FROM public."HumanChatPaidSession" s LEFT JOIN public."HumanChatChargedMinute" m ON m.session_id=s.id
LEFT JOIN public."Transaction" debit ON debit."referenceId"=m.debit_reference
LEFT JOIN public."Transaction" earning ON earning."referenceId"=m.earning_reference
GROUP BY s.id
HAVING s.state='settlement_pending' OR count(m.minute) <> s.charged_minutes
  OR (s.settled_at IS NOT NULL AND s.settled_paise <> coalesce(sum(m.charge_paise),0))
  OR bool_or(m.minute IS NOT NULL AND (debit.id IS NULL OR earning.id IS NULL
    OR debit."walletId" <> s.payer_wallet_id OR earning."walletId" <> s.consultant_wallet_id
    OR debit.type::text <> 'PAYMENT' OR earning.type::text <> 'COMMISSION'
    OR debit.amount::numeric <> -m.charge_paise::numeric/100
    OR earning.amount::numeric <> (m.charge_paise-m.fee_paise)::numeric/100
    OR m.charge_paise <> s.rate_paise OR m.fee_paise <> s.fee_paise OR m.minute > s.charged_minutes))
ORDER BY s.id;
ROLLBACK;
