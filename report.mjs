// Same on-wire format as the Android export. Keep this independent of the database.
export const MAX_REPORT=145000;
export function parseReport(body){
 let data;
 try{data=JSON.parse(body)}catch{return null}
 if(!data||!["build,description,diagnostics,id","build,description,diagnostics,id,image"].includes(Object.keys(data).sort().join())||
    typeof data.id!=="string"||!/^[0-9a-f]{32}$/.test(data.id)||
    !Number.isInteger(data.build)||data.build<1||data.build>999999999||
    typeof data.description!=="string"||!data.description.trim()||data.description.length>300||
    typeof data.diagnostics!=="string"||data.diagnostics.length>15000||
    !/^[a-zA-Z0-9_.:$ \n-]*$/.test(data.diagnostics))return null;
 const {id,build,description,diagnostics,image=null}=data;
 if(image!==null){
   if(build<426||typeof image!=="string"||image.length>120000||image.length%4||
      !image.startsWith("/9j/")||/[^a-zA-Z0-9+/=]/.test(image))return null;
   let bytes;
   try{bytes=atob(image)}catch{return null}
   if(!bytes.endsWith("\xff\xd9")||bytes.indexOf("\xff\xc0\x00\x11\x08\x01\x68\x02\x80")<0)return null;
 }
 return {id,build,description,diagnostics,image};
}
export function matches(prior,report){
 return !!prior&&prior.build===report.build&&prior.description===report.description&&
   prior.diagnostics===report.diagnostics&&prior.image===report.image;
}
