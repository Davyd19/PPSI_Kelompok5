'use strict';
const { Op } = require('sequelize');
const { models } = require('../../models');
const fail = require('../../utils/api-error');
const {
  ID_MONTHS_FULL,
  ensureStudent,
  getStudentProfile,
  jakartaDate,
  fmtTime,
  fmtDateLong,
} = require('./helpers');

exports.scanAttendance = async (req,res) => {
  ensureStudent(req);
  const code=req.body?.qr_code;
  if(typeof code !== 'string' || code.startsWith('EKSKUL:')) throw fail(422,'QR_INVALID','Pindai QR presensi sekolah dari Guru. Presensi ekskul dicatat Pembina.');
  const student=await getStudentProfile(req);
  const original=req.body;
  req.body={kode:code};
  let result;
  try {
    await require('../presensi-sekolah.controller').scan(req,{status(){return this;},json(payload){result=payload.data;}});
  } finally {req.body=original;}
  res.status(201).json({data:{...result,status:'success',message:'Presensi Berhasil',
    description:'Kehadiran tercatat di SIM Kesiswaan.',presensi_id:result.id,
    check_in_time:fmtTime(result.waktu_presensi),date_formatted:fmtDateLong(result.waktu_presensi),
    student_name:student.name,student_classroom:student.classroom,student_nisn:student.nisn}});
};

exports.attendanceHistory=async(req,res)=>{ensureStudent(req);res.set('Cache-Control','no-store').json({data:{...await require('../../utils/attendance-history').history(req.user.id,req.query),student:await getStudentProfile(req)}});};
