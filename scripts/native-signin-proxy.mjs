import http from 'node:http';
const server=http.createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,'http://localhost').pathname;
    if(path==='/probe-health'){res.end('ready');return;}
    if(!['GET','HEAD','OPTIONS'].includes(req.method)&&!['/api/auth/login','/api/auth/logout'].includes(path)){
      console.log(JSON.stringify({stubbed:req.method,path}));
      res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({ok:true,id:'native-probe',deviceId:'native-probe'}));return;
    }
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const headers={...req.headers};delete headers.host;delete headers.connection;delete headers['accept-encoding'];
    const upstream=await fetch('https://vndrly.ai'+req.url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks),signal:AbortSignal.timeout(30000)});
    res.statusCode=upstream.status;
    for(const [key,value]of upstream.headers){if(!['content-encoding','content-length','transfer-encoding','connection'].includes(key))res.setHeader(key,value);}
    res.end(Buffer.from(await upstream.arrayBuffer()));
  }catch(error){console.log(JSON.stringify({error:error.message,path:new URL(req.url,'http://localhost').pathname}));res.writeHead(502);res.end('probe upstream unavailable');}
});
server.listen(8787,'0.0.0.0',()=>console.log('Read-only business API proxy ready'));
