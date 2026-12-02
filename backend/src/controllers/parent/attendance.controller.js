const {requireParent,resolveChildContext}=require('./helpers');
exports.attendanceHistory=async(req,res)=>{
 requireParent(req);const {children,child}=await resolveChildContext(req);
 if(!child)return res.json({data:{children:[],child:null,calendar_records:[],stats:{}}});
 res.set('Cache-Control','no-store').json({data:{...await require('../../utils/attendance-history').history(child.id,req.query),children,child}});
};
