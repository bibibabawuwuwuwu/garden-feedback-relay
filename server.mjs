import {createServer} from "node:http";
import {isIP} from "node:net";
import {MAX_REPORT,parseReport} from "./report.mjs";

const MAX_ACTIVATION=1024;
const DIGEST=/^[0-9a-f]{64}$/;
const DAYS={D:1,W:7,M:30,Q:90,P:0};
const ACTIVATION_ERRORS=new Set([400,404,409,410,412,423,426,428,429]);

async function readBody(stream,limit){
 let size=0;
 const chunks=[];
 for await(const chunk of stream){
   size+=chunk.length;
   if(size>limit)return null;
   chunks.push(chunk);
 }
 return Buffer.concat(chunks).toString("utf8");
}

function parseActivation(body){
 if(Buffer.byteLength(body)>256)return null;
 let data;
 try{data=JSON.parse(body)}catch{return null}
 const count=Object.keys(data||{}).length;
 if(body.split(":").length!==count+1)return null;
 if(count!==2 && !(count===3 && ["start","move","sync"].includes(data.op))
     && !(count===4 && data.op==="renew" && typeof data.prev==="string" && DIGEST.test(data.prev)))return null;
 if(!data||
    typeof data.token!=="string"||!DIGEST.test(data.token)||
    typeof data.device!=="string"||!DIGEST.test(data.device))return null;
 return data;
}

// The client verifies the signature. The relay checks the wire format and binds the reply to this request.
function validReceipt(body,data){
 if(!body)return false;
 const lines=body.split("\n");
 if(lines.length!==2)return false;
 const fields=lines[0].split(",");
 const [version,token,device,plan,first,expires,now]=fields;
 const v2=fields.length===9 && version==="garden-activation-v2" && data.op
     && /^[0-9]{1,9}$/.test(fields[7]) && /^(0|[1-9][0-9]{9})$/.test(fields[8]);
 if((!v2 && (fields.length!==7||version!=="garden-activation-v1"||plan==="Q"))||token!==data.token||device!==data.device||
    !Object.hasOwn(DAYS,plan)||![first,expires,now].every(value=>/^(0|[1-9]\d{0,14})$/.test(value)))return false;
 if(+first===0||+first>+now||(plan==="P"?+expires!==0:v2?+expires<+first+DAYS[plan]*86400:+expires!==+first+DAYS[plan]*86400)||
    (plan!=="P"&&+now>=+expires))return false;
 const signature=Buffer.from(lines[1],"base64");
 return signature.length===256&&signature.toString("base64")===lines[1];
}

async function activate(put,body,reply){
 const data=parseActivation(body);
 if(!data)return reply(400);
 const response=await put.activate(body);
 if(response.status!==200){
   await response.body?.cancel();
   return reply(ACTIVATION_ERRORS.has(response.status)?response.status:503);
 }
 const receipt=await readBody(response.body,MAX_ACTIVATION);
 return validReceipt(receipt,data)?reply(200,receipt):reply(503);
}

export function createInbox(put,clock=()=>Math.floor(Date.now()/1000)){
 // Short-lived, per-instance counters only. Do not store IPs with feedback.
 let window=0,total=0;
 const counts=new Map();
 return createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
   function reply(status,body=""){
     res.writeHead(status,{"content-type":"text/plain; charset=utf-8","cache-control":"no-store",
                          "x-content-type-options":"nosniff"});
     res.end(body);
   }
   try{
     if(req.method==="GET"&&req.url==="/v1/health")return reply(200,"garden-inbox-v1");
     const activation=req.url==="/v1/activate";
     if(req.method!=="POST"||(!activation&&req.url!=="/v1/reports"))return reply(404);
     const limit=activation?MAX_ACTIVATION:MAX_REPORT;
     if(req.headers["content-type"]?.split(";")[0].trim().toLowerCase()!=="application/json")return reply(activation?400:415);
     if(req.headers["content-encoding"]||Number(req.headers["content-length"])>limit)return reply(activation?400:413);
     const now=clock(),minute=Math.floor(now/60);
     if(window!==minute){window=minute;total=0;counts.clear()}
     const ip=req.headers["x-real-ip"];
     const source=isIP(ip||"")?ip:req.socket.remoteAddress;
     const count=counts.get(source)||0;
     if(++total>120||count>=10)return reply(429);
     counts.set(source,count+1);
     const body=await readBody(req,limit);
     if(body===null)return reply(activation?400:413);
     if(activation)return await activate(put,body,reply);
     const data=parseReport(body);
     if(!data)return reply(400);
     if(!await put(data,now))return reply(409);
     reply(200,data.id);
   }catch{reply(503)}
 });
}
