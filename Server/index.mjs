import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execFileAsync=promisify(execFile);
const PORT=Number(process.env.PORT||4000),HOST=process.env.HOST||"0.0.0.0";
const DEX=(process.env.DEXSCREENER_BASE_URL||"https://api.dexscreener.com").replace(/\/$/,"");
const CHAIN_IDS={sol:"solana",eth:"ethereum",bsc:"bsc",base:"base"};
const EVM_IDS={ethereum:"1",bsc:"56",base:"8453",arbitrum:"42161",optimism:"10",polygon:"137",avalanche:"43114"};
const RPCS=safeJson(process.env.EVM_RPC_URLS,{});
const cache=new Map();
const seedRefs=[
{chainId:"solana",tokenAddress:"DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"},
{chainId:"solana",tokenAddress:"EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"},
{chainId:"solana",tokenAddress:"MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5"},
{chainId:"solana",tokenAddress:"7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr"},
{chainId:"solana",tokenAddress:"9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump"},
{chainId:"ethereum",tokenAddress:"0x6982508145454Ce325dDbE47a25d4ec3d2311933"},
{chainId:"ethereum",tokenAddress:"0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE"},
{chainId:"ethereum",tokenAddress:"0xcf0C122c6b73ff809C693DB761e7BaeBe62b6a2E"},
{chainId:"ethereum",tokenAddress:"0xE0f63A424a4439cBE457D80E4f4b51aD25b2c56C"},
{chainId:"ethereum",tokenAddress:"0xaaeE1A9723aaDB7afA2810263653A34bA2C21C7a"},
{chainId:"base",tokenAddress:"0x532f27101965dd16442E59d40670FaF5eBB142E4"}
];
function safeJson(v,f){try{return JSON.parse(v)}catch{return f}}
function cached(k,ttl,work){const h=cache.get(k);if(h&&h.until>Date.now())return h.value;const value=Promise.resolve().then(work);cache.set(k,{until:Date.now()+ttl,value});value.catch(()=>cache.delete(k));if(cache.size>500)cache.delete(cache.keys().next().value);return value}
async function jsonFetch(url,timeout=9000){const r=await fetch(url,{headers:{accept:"application/json"},signal:AbortSignal.timeout(timeout)});if(!r.ok)throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);return r.json()}
async function dex(path,ttl=30000){return cached("dex:"+path,ttl,()=>jsonFetch(DEX+path))}
const arr=v=>Array.isArray(v)?v:[];
const key=(c,a)=>c+":"+String(a).toLowerCase();
const num=v=>{if(v===null||v===undefined||v==="")return null;const x=Number(v);return Number.isFinite(x)?x:null};
const pct=v=>{const x=num(v);return x!==null&&x>=0&&x<=1?x*100:null};
function safeUrl(v){try{const u=new URL(v);return ["http:","https:"].includes(u.protocol)?u.toString():null}catch{return null}}
function normalizePairs(pairs){
 const groups=new Map();
 for(const p of pairs){const c=p.chainId,a=p.baseToken?.address;if(!c||!a||!p.pairAddress)continue;const k=key(c,a);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p)}
 return [...groups.values()].map(pools=>{
  const active=pools.filter(p=>(p.volume?.h24||0)>=1000),p=[...(active.length?active:pools)].sort((a,b)=>(b.liquidity?.usd||0)-(a.liquidity?.usd||0))[0],info=pools.find(x=>x.info?.imageUrl)?.info||p.info||{},created=pools.map(x=>num(x.pairCreatedAt)).filter(x=>x!==null&&x>0);
  return {id:key(p.chainId,p.baseToken.address),chainId:p.chainId,address:p.baseToken.address,pairAddress:p.pairAddress,dexId:p.dexId||"unknown",name:p.baseToken.name||"Unknown token",symbol:p.baseToken.symbol||"???",logoUrl:safeUrl(info.imageUrl),priceUsd:num(p.priceUsd),priceChange:{m5:num(p.priceChange?.m5),h1:num(p.priceChange?.h1),h6:num(p.priceChange?.h6),h24:num(p.priceChange?.h24)},marketCap:num(p.marketCap),fdv:num(p.fdv),liquidityUsd:num(p.liquidity?.usd),volume24h:num(p.volume?.h24),buys24h:num(p.txns?.h24?.buys),sells24h:num(p.txns?.h24?.sells),pairCreatedAt:created.length?Math.min(...created):null,url:safeUrl(p.url)||`https://dexscreener.com/${encodeURIComponent(p.chainId)}/${encodeURIComponent(p.pairAddress)}`,websites:arr(info.websites).map(x=>safeUrl(x.url)).filter(Boolean),socials:arr(info.socials).map(s=>({platform:String(s.platform||s.type||"link").toLowerCase(),url:safeUrl(s.url)})).filter(s=>s.url),boosts:Math.max(0,...pools.map(x=>x.boosts?.active||0)),curated:false};
 });
}
const bool=v=>v===true||v===1||v==="1"||v==="true"||v==="yes";
function boolOrNull(v){if([true,1,"1","true","yes"].includes(v))return true;if([false,0,"0","false","no"].includes(v))return false;return null}
function mapGoPlus(r={}){const tax=v=>{const n=num(v);return n===null?null:n*100};return {honeypot:boolOrNull(r.is_honeypot),openSource:boolOrNull(r.is_open_source),mintable:boolOrNull(r.is_mintable),proxy:boolOrNull(r.is_proxy),blacklisted:boolOrNull(r.is_blacklisted),hiddenOwner:boolOrNull(r.hidden_owner),ownerCanChangeBalance:boolOrNull(r.owner_change_balance),canTakeBackOwnership:boolOrNull(r.can_take_back_ownership),cannotSellAll:boolOrNull(r.cannot_sell_all),buyTaxPct:tax(r.buy_tax),sellTaxPct:tax(r.sell_tax),holderCount:num(r.holder_count),lpHolderCount:num(r.lp_holder_count)}}
function riskFlags(g={}){const f=[],add=(id,severity,label,evidence)=>f.push({id,severity,label,evidence});if(g.honeypot===true)add("honeypot","critical","Honeypot signal","GoPlus reports selling may be blocked.");if(g.mintable===true)add("mintable","high","Minting remains possible","GoPlus reports the token can be minted.");if(g.blacklisted===true)add("blacklist","high","Blacklist capability or state detected","GoPlus reports blacklist-related risk.");if(g.hiddenOwner===true||g.canTakeBackOwnership===true)add("owner-control","high","Privileged ownership capability","GoPlus reports potentially dangerous owner permissions.");if(g.cannotSellAll===true)add("sell-restriction","high","Sell restriction signal","GoPlus reports some holders may be unable to sell all tokens.");if(g.sellTaxPct!=null&&g.sellTaxPct>=10)add("sell-tax","high","High sell tax",String(g.sellTaxPct)+"%");if(g.proxy===true)add("proxy","medium","Proxy contract detected","Proxy implementation and upgrade authority need separate verification.");return f}
async function evmProbe(chain,address){
 const rpc=RPCS[chain];if(!rpc||!EVM_IDS[chain])return {status:"not_configured",chainRpc:false,contractCode:"unknown",proxy:{implementation:"unknown",admin:"unknown",beacon:"unknown"},owner:"unknown"};
 let id=0;const rpcCall=async(method,params)=>{const r=await fetch(rpc,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:++id,method,params}),signal:AbortSignal.timeout(9000)});if(!r.ok)throw new Error("RPC HTTP "+r.status);const b=await r.json();if(b.error)throw new Error(b.error.message||"RPC error");return b.result};
 const slot=hex=>rpcCall("eth_getStorageAt",[address,hex,"latest"]),slots={implementation:"0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",admin:"0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103",beacon:"0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50"};
 try{
  const [code,impl,admin,beacon,ownerResult,getOwnerResult]=await Promise.all([rpcCall("eth_getCode",[address,"latest"]),slot(slots.implementation),slot(slots.admin),slot(slots.beacon),rpcCall("eth_call",[{to:address,data:"0x8da5cb5b"},"latest"]).catch(()=>null),rpcCall("eth_call",[{to:address,data:"0x893d20e8"},"latest"]).catch(()=>null)]);
  const addr=v=>v&&/^0x0{24}[0-9a-fA-F]{40}$/.test(v)&&!/^0x0+$/.test(v)?"0x"+v.slice(-40):null,implementation=addr(impl),adminAddress=addr(admin),beaconAddress=addr(beacon),word=ownerResult||getOwnerResult,owner=word&&/^0x0{24}[0-9a-fA-F]{40}$/.test(word)&&!/^0x0+$/.test(word)?"0x"+word.slice(-40):word==="0x"+"0".repeat(64)?"renounced":"unknown";
  return {status:"ok",chainRpc:true,contractCode:code&&code!=="0x"?"present":"empty",proxy:{implementation:implementation||"not_detected",admin:adminAddress||"not_detected",beacon:beaconAddress||"not_detected"},owner,ownerReadMethod:ownerResult?"owner()":getOwnerResult?"getOwner()":"unavailable",note:"EIP-1967 slots and common owner getters only; not a full proxy or privilege audit."};
 }catch(e){return {status:"error",chainRpc:true,error:String(e.message||e),contractCode:"unknown",proxy:{implementation:"unknown",admin:"unknown",beacon:"unknown"},owner:"unknown"}}
}
const GOPLUS_CHAIN_IDS={ethereum:"1",bsc:"56",base:"8453",arbitrum:"42161",optimism:"10",polygon:"137",avalanche:"43114"};
async function goPlusSecurity(chain,address){const id=GOPLUS_CHAIN_IDS[chain];if(!id)return null;return cached("goplus:"+chain+":"+address.toLowerCase(),300000,async()=>{const raw=await jsonFetch("https://api.gopluslabs.io/api/v1/token_security/"+id+"?contract_addresses="+encodeURIComponent(address),10000);const rows=raw?.result||{},row=rows[address.toLowerCase()]||rows[address]||Object.values(rows)[0];return row&&typeof row==="object"?row:null})}
async function rugcheckSecurity(chain,address){if(chain!=="solana")return null;return cached("rugcheck:"+address,300000,async()=>jsonFetch("https://api.rugcheck.xyz/v1/tokens/"+encodeURIComponent(address)+"/report",10000))}
async function securityReport(chain,address){
 const [gp,rc,ev]=await Promise.allSettled([goPlusSecurity(chain,address),rugcheckSecurity(chain,address),evmProbe(chain,address)]),go=gp.status==="fulfilled"&&gp.value?mapGoPlus(gp.value):null,rug=rc.status==="fulfilled"&&rc.value?rc.value:null,evm=ev.status==="fulfilled"?ev.value:{status:"error",error:String(ev.reason?.message||ev.reason)};
 const rugRisks=arr(rug?.risks).map(x=>({name:String(x.name||"Risk"),level:String(x.level||"unknown"),description:String(x.description||"")}));
 const solAuthority=rug?.token?{mintAuthority:rug.token.mintAuthority??"unknown",freezeAuthority:rug.token.freezeAuthority??"unknown"}:null;
 const flags=riskFlags(go||{});for(const r of rugRisks){const level=String(r.level).toLowerCase();if(["danger","critical","high"].includes(level))flags.push({id:"rugcheck:"+String(r.name).toLowerCase().replace(/[^a-z0-9]+/g,"-"),severity:level==="danger"?"critical":"high",label:"RugCheck: "+r.name,evidence:r.description||"RugCheck flagged this token."})}
 return {chain,address,checkedAt:new Date().toISOString(),providerSignals:{goPlus:go?{status:"reported",data:go,rawSource:"GoPlus"}:{status:chain==="solana"?"not_applicable":(GOPLUS_CHAIN_IDS[chain]?"unavailable":"not_supported")},rugCheck:rug?{status:"reported",risks:rugRisks,score:num(rug.score),token:solAuthority,rawSource:"RugCheck"}:{status:chain==="solana"?"unavailable":"not_applicable"}},onChain:evm,independentChecks:{lpLocker:{status:"unknown",reason:"No chain-specific locker registry/event decoder configured. A provider lock score is not proof of locker identity or unlock time."},proxyAdmin:{status:evm.proxy?.admin&&evm.proxy.admin!=="not_detected"?"observed":"unknown",value:evm.proxy?.admin??"unknown",reason:"EIP-1967 admin slot only; custom proxy patterns may not be detected."},dynamicTaxAndBlacklist:{status:go?.blacklisted===true?"risk_signal":"unknown",reason:"GoPlus flags are third-party signals, not full verified-source permission-path analysis."},walletClustering:{status:"unknown",reason:"No address-level holder/funding graph provider configured."},solanaAuthorities:{status:solAuthority?"reported":"unknown",...solAuthority}},riskFlags:flags,disclaimer:"GoPlus and RugCheck provide third-party risk signals, not an audit. Limited RPC reads are not a full audit. Unknown does not mean safe."}
}
function rankMatches(tokens){return tokens.map(token=>{const v=Math.log10(Math.max(1,token.volume24h||0))/9,l=Math.log10(Math.max(1,token.liquidityUsd||0))/8,m=Math.max(-1,Math.min(1,(token.priceChange?.h24||0)/100)),score=Math.round(Math.max(0,Math.min(100,(v*.4+l*.35+(m+1)*.125)*100)));return {token,score,reasons:["24h volume","pool liquidity","24h momentum"]}}).sort((a,b)=>b.score-a.score).slice(0,12)}
const GECKO_NETWORKS={solana:"solana",ethereum:"eth",bsc:"bsc",base:"base"};
async function geckoPools(network,kind){const endpoint=kind==="trending"?"trending_pools":"new_pools";return cached("gecko:"+network+":"+kind,60000,()=>jsonFetch("https://api.geckoterminal.com/api/v2/networks/"+network+"/"+endpoint+"?page=1",10000))}
async function discovery(){return cached("discover",Number(process.env.CACHE_TTL_MS||30000),async()=>{
 const dexNames=["dex:top-boosts","dex:latest-boosts","dex:latest-profiles","dex:community-takeovers"],dexJobs=[dex("/token-boosts/top/v1",60000),dex("/token-boosts/latest/v1",60000),dex("/token-profiles/latest/v1",60000),dex("/community-takeovers/latest/v1",60000)],geckoNetworks=Object.keys(GECKO_NETWORKS),geckoJobs=geckoNetworks.flatMap(n=>["trending","new"].map(k=>({source:"gecko:"+n+":"+k,run:()=>geckoPools(GECKO_NETWORKS[n],k)}))),settled=await Promise.allSettled([...dexJobs,...geckoJobs.map(x=>x.run())]),sourceStatus=settled.map((r,i)=>({source:i<4?dexNames[i]:geckoJobs[i-4].source,status:r.status,...(r.status==="rejected"?{error:String(r.reason?.message||r.reason)}:{})})),refs=[...seedRefs];
 for(let i=0;i<4;i++)if(settled[i].status==="fulfilled")refs.push(...arr(settled[i].value));
 for(let i=4;i<settled.length;i++){const r=settled[i];if(r.status!=="fulfilled")continue;for(const pool of arr(r.value?.data)){const rel=pool.relationships?.base_token?.data?.id||"",address=rel.includes("_")?rel.slice(rel.indexOf("_")+1):"";const network=geckoJobs[i-4].source.split(":")[1],chainId=network==="solana"?"solana":network==="ethereum"?"ethereum":network;if(address)refs.push({chainId,tokenAddress:address})}}
 const byChain=new Map();for(const r of refs){if(!r.chainId||!r.tokenAddress)continue;const set=byChain.get(r.chainId)||new Map();if(set.size<150)set.set(String(r.tokenAddress).toLowerCase(),r.tokenAddress);byChain.set(r.chainId,set)}
 const batchesToRun=[];for(const [chain,addresses] of byChain){const list=[...addresses.values()];for(let i=0;i<list.length;i+=30)batchesToRun.push({source:"dex:pairs:"+chain,run:()=>jsonFetch(DEX+"/tokens/v1/"+encodeURIComponent(chain)+"/"+list.slice(i,i+30).map(encodeURIComponent).join(","),10000)})}
 const batches=await Promise.allSettled(batchesToRun.map(x=>x.run()));for(let i=0;i<batches.length;i++)sourceStatus.push({source:batchesToRun[i].source,status:batches[i].status,...(batches[i].status==="rejected"?{error:String(batches[i].reason?.message||batches[i].reason)}:{})});
 const pairs=batches.flatMap(x=>x.status==="fulfilled"?arr(x.value):[]),wanted=new Set([...byChain.entries()].flatMap(([c,m])=>[...m.keys()].map(a=>key(c,a)))),tokens=normalizePairs(pairs).filter(t=>wanted.has(key(t.chainId,t.address))).sort((a,b)=>(b.volume24h||0)-(a.volume24h||0)),failedSources=sourceStatus.filter(x=>x.status==="rejected");
 return {tokens,matches:rankMatches(tokens),matchEngine:"server-heuristic",source:"dexscreener+geckoterminal",sourceStatus,failedSources,partial:failedSources.length>0,updatedAt:Date.now()}
})}
const validChain=v=>/^[a-z0-9-]{2,30}$/.test(v),validAddress=v=>/^[a-zA-Z0-9:_.-]{3,120}$/.test(v)&&!v.includes("..");
function send(res,status,body){const raw=JSON.stringify(body);res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store","content-length":Buffer.byteLength(raw)});res.end(raw)}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url||"/","http://localhost"),allowed=(process.env.CORS_ORIGINS||"").split(",").map(x=>x.trim()).filter(Boolean),origin=req.headers.origin;
 if(origin&&allowed.includes(origin)){res.setHeader("access-control-allow-origin",origin);res.setHeader("vary","Origin");res.setHeader("access-control-allow-headers","authorization,content-type");res.setHeader("access-control-allow-methods","GET,OPTIONS")}
 if(req.method==="OPTIONS"){res.writeHead(204);return res.end()}if(req.method!=="GET")return send(res,405,{error:"Method not allowed"});
 if(url.pathname==="/health")return send(res,200,{ok:true,service:"MeTrackerCoin Server",securityProviders:["goplus","rugcheck"],rpcChains:Object.keys(RPCS),time:new Date().toISOString()});
 if(process.env.API_SECRET&&req.headers.authorization!=="Bearer "+process.env.API_SECRET)return send(res,401,{error:"Unauthorized"});
 try{
  if(url.pathname==="/v1/discover")return send(res,200,await discovery());
  if(url.pathname==="/v1/search"){const q=(url.searchParams.get("q")||"").trim();if(!q||q.length>100)return send(res,400,{error:"Query must be 1-100 characters."});const data=await dex("/latest/dex/search?q="+encodeURIComponent(q),20000);return send(res,200,{tokens:normalizePairs(arr(data?.pairs)).sort((a,b)=>(b.liquidityUsd||0)-(a.liquidityUsd||0)).slice(0,40),source:"dexscreener",partial:false,sourceStatus:[{source:"dex:search",status:"fulfilled"}]})}
  const m=url.pathname.match(/^\/v1\/(token|security)\/([^/]+)\/([^/]+)$/);if(m){const [,kind,chain,address]=m;if(!validChain(chain)||!validAddress(address))return send(res,400,{error:"Invalid chain or address."});if(kind==="security")return send(res,200,await securityReport(chain,address));const data=await dex("/latest/dex/tokens/"+encodeURIComponent(address),15000),token=normalizePairs(arr(data?.pairs)).find(t=>t.chainId===chain&&t.address.toLowerCase()===address.toLowerCase());if(!token)return send(res,404,{error:"No DexScreener pools found for this token."});const report=await securityReport(chain,address);token.securityReport=report;const providerStatus=Object.entries(report.providerSignals).map(([source,value])=>({source,status:value.status}));return send(res,200,{token,source:"dexscreener",partial:providerStatus.some(x=>x.status==="unavailable"),sourceStatus:[{source:"dex:token",status:"fulfilled"},...providerStatus]})}
  return send(res,404,{error:"Not found"})
 }catch(e){return send(res,502,{error:String(e?.message||e),partial:true})}
});
server.listen(PORT,HOST,()=>process.stdout.write(`MeTrackerCoin Server listening on http://${HOST}:${PORT}\n`));
