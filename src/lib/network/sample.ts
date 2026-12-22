/** A small edge list for trying the tool. Accounts are invented handles. Includes a reversed
 *  duplicate, a self-loop, a blank endpoint and a weight that is not a number, so the checks show. */
export const sampleEdgesCsv = `source,target,weight
acc_ayla,acc_noor,3
acc_noor,acc_ayla,2
acc_ayla,acc_rami,1
acc_rami,acc_hana,4
acc_hana,acc_ayla,1
acc_hana,acc_samir,2
acc_samir,acc_samir,1
,acc_noor,1
acc_noor,acc_dina,
acc_dina,acc_rami,1,5
acc_dina,acc_omar,2
acc_omar,acc_hana,n/a
acc_tala,acc_omar,1
`;

/** A small table of posts for trying posts-to-network. Invented accounts; Arabic and English. */
export const samplePostsCsv = `author,text,reply_to,date
acc_ayla,"Great panel today with @acc_noor and @acc_rami #MediaLiteracy #الإعلام",,2026-03-01
acc_noor,"Thanks @acc_ayla! Slides are up #MediaLiteracy",acc_ayla,2026-03-01
acc_rami,"شكرًا @acc_ayla على النقاش #الإعلام #التحقق",acc_ayla,2026-03-02
acc_hana,"New fact-check guide #التحقق #FactCheck @acc_dina",,2026-03-03
acc_dina,"Using it in class this week @acc_hana #FactCheck",acc_hana,2026-03-03
acc_samir,"Who is covering the election debate? #Elections",,2026-03-05
acc_omar,"@acc_samir we are, live from 8pm #Elections #الإعلام",acc_samir,2026-03-05
acc_tala,"Reading list for students #MediaLiteracy #FactCheck",,2026-03-06
acc_noor,"@acc_tala adding this to our course #MediaLiteracy",acc_tala,2026-03-07
acc_ayla,"Debate coverage was strong @acc_omar #Elections",acc_omar,2026-03-08
acc_lina,"First post here, hello everyone",,2026-03-09
`;
