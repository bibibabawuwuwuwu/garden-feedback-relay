import {createServer} from "node:http";
import {isIP} from "node:net";
import {MAX_REPORT,parseReport} from "./report.mjs";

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
     if(req.method!=="POST"||req.url!=="/v1/reports")return reply(404);
     if(req.headers["content-type"]?.split(";")[0].trim().toLowerCase()!=="application/json")return reply(415);
     if(req.headers["content-encoding"]||Number(req.headers["content-length"])>MAX_REPORT)return reply(413);
     const now=clock(),minute=Math.floor(now/60);
     if(window!==minute){window=minute;total=0;counts.clear()}
     const ip=req.headers["x-real-ip"];
     const source=isIP(ip||"")?ip:req.socket.remoteAddress;
     const count=counts.get(source)||0;
     if(++total>120||count>=10)return reply(429);
     counts.set(source,count+1);
     let size=0;
     const chunks=[];
     for await(const chunk of req){
       size+=chunk.length;
       if(size>MAX_REPORT)return reply(413);
       chunks.push(chunk);
     }
     const data=parseReport(Buffer.concat(chunks).toString("utf8"));
     if(!data)return reply(400);
     if(!await put(data,now))return reply(409);
     reply(200,data.id);
   }catch{reply(503)}
 });
}
